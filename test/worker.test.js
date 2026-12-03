import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import api from '../src/worker.js';
import { smoke } from '../scripts/smoke-test.js';
import { utcDay, validDay, FEATURES, OUTCOMES } from '../src/schema.js';
import { environment, localD1, post, query, report } from './local-d1.js';

test('cloud smoke procedure against a local Worker and database; production origin rejected before I/O', async () => {
  const env = environment();
  const send = (url, options) => api.fetch(new Request(url, options), env);
  await assert.rejects(smoke('https://world-telemetry.example.workers.dev', env.ADMIN_TOKEN, send), /test workers.dev/);
  assert.equal(env.DB.sql.prepare('SELECT count(*) n FROM receipts').get().n, 0);
  const { day, keyHash } = await smoke('https://world-telemetry-test-20261202.local.workers.dev', env.ADMIN_TOKEN, send);
  assert.equal(env.DB.sql.prepare('SELECT pending FROM receipts WHERE day=? AND key_hash=?').get(day, keyHash).pending, 0);
});

test('UTC rollups count installations once per feature, preserve independent outcomes and hosts', async () => {
  const env = environment();
  const counts = Object.fromEntries([...FEATURES, ...OUTCOMES].map(k => [k, 3]));
  counts.world_active = 1;
  const a = report(counts);
  const key = randomUUID();
  for (const body of [a, { ...a, counts: Object.fromEntries(Object.entries(counts).reverse()) }]) {
    assert.deepEqual(await (await post(env, body, key)).json(), { accepted: true });
  }
  assert.equal((await post(env, report({ 'model_import.io': 2, motion_preview: 65535 }))).status, 200);
  assert.equal((await post(env, { ...a, host: 'other' })).status, 200);
  assert.equal((await post(env, report({}))).status, 200);
  const { hosts } = await (await query(env)).json();
  assert.equal(hosts.cortico.dau, 1);
  assert.equal(hosts.other.dau, 1);
  for (const metric of [...FEATURES, ...OUTCOMES, 'model_import']) {
    assert.deepEqual(hosts.other.metrics[metric], { installs: 1, frequency: 3 });
    const extra = { 'model_import.io': 2, model_import: 0, motion_preview: 65535 }[metric];
    assert.deepEqual(hosts.cortico.metrics[metric], { installs: extra === undefined ? 1 : 2, frequency: 3 + (extra ?? 0) });
  }
  for (const conflict of [{ ...a, host: 'other' }, report({ dance_start: 1 })]) {
    assert.equal((await post(env, conflict, key)).status, 409);
  }
  assert.deepEqual((await (await query(env)).json()).hosts, hosts);
  assert.equal((await post(env, report({}, -2), key)).status, 200);
  const hashes = env.DB.sql.prepare('SELECT DISTINCT key_hash FROM receipts').all();
  assert.equal(hashes.length, 5);
});

test('input whitelist, dates, key format and count boundaries reject before storage', async () => {
  const env = environment();
  const base = report();
  for (const invalid of [null, [], 1, {}, { ...base, id: 'extra' }, { ...base, host: undefined }]) {
    assert.equal((await post(env, invalid)).status, 400);
  }
  for (const patch of [
    { schemaVersion: '1' }, { schemaVersion: 2 }, { host: 'Cortico' },
    ...[-3, 0, 1].map(n => ({ day: utcDay(Date.now(), n) })),
    { day: null }, { day: base.day + 'T00:00:00Z' },
    ...[[], null, 1, { uid: 1 }, { model_import: 1 }, { 'model_import.foo': 1 },
      { window_test: 65536 }, { window_test: 0 }, { window_test: -1 }, { window_test: 1.5 },
      { window_test: true }, { world_active: 2 }, { motion_preview: '1' },
      JSON.parse('{"__proto__":1}')].map(counts => ({ counts })),
  ]) assert.equal((await post(env, { ...base, ...patch })).status, 422);
  assert.equal(validDay('2026-02-30', Date.UTC(2026, 2, 2), 90), false);
  assert.equal(validDay('2024-02-29', Date.UTC(2024, 2, 1), 2), true);
  for (const key of ['', 'static-install', randomUUID().toUpperCase(), randomUUID().replace(/^(.{14})4/, '$15')]) {
    assert.equal((await post(env, base, key)).status, 400);
  }
  for (const data of ['{', '{"counts":{},"coun\\u0074s":{}}', JSON.stringify(base).replace('"world_active":1', '"world_active":2,"world_active":1')]) {
    assert.equal((await post(env, data, undefined, {}, true)).status, 400);
  }
  assert.equal(env.DB.sql.prepare('SELECT count(*) n FROM receipts').get().n, 0);
  const wire = JSON.stringify(base);
  assert.equal((await post(env, wire.replace('"world_active":1', '"world_active":1.00000000000000001'), undefined, {}, true)).status, 422);
  assert.equal((await post(env, wire.replace('"world_active":1', '"world_active":0.10e1'), undefined, {}, true)).status, 200);
});

test('body is bounded with or without a declared length; invalid media, utf8 and stalled streams', async () => {
  const env = environment();
  const key = randomUUID();
  for (const [headers, status] of [
    [{ 'Content-Type': 'text/plain' }, 415], [{ 'Content-Encoding': 'gzip' }, 415],
    [{ 'Content-Length': '2049' }, 413], [{ 'Content-Length': 'x' }, 400], [{ 'Content-Length': '2' }, 400],
  ]) assert.equal((await post(env, report(), key, headers)).status, status);
  const padded = JSON.stringify(report()).padEnd(2048, ' ');
  assert.equal((await post(env, padded, key, {}, true)).status, 200);
  let cancelled = false;
  const stream = new ReadableStream({
    pull(c) { c.enqueue(new Uint8Array(511)); }, cancel() { cancelled = true; },
  });
  assert.equal((await post(env, stream, key, {}, true)).status, 413);
  assert.ok(cancelled);
  assert.equal((await post(env, new Uint8Array([0xff]), key, {}, true)).status, 400);
  assert.equal((await post(env, new ReadableStream({}), key, {}, true)).status, 408);
});

test('admin, routes, methods and fail-closed limits protect D1 and never echo input', async () => {
  const env = environment();
  const unauthorized = await query(env, undefined, 'bad');
  assert.equal(unauthorized.status, 401);
  assert.equal(unauthorized.headers.get('cache-control'), 'no-store');
  assert.equal((await query(env, undefined, '0'.repeat(64))).status, 401);
  for (const arg of ['bad', utcDay(Date.now()), utcDay(Date.now(), -91), report().day + '&day=' + report().day]) {
    assert.equal((await query(env, arg)).status, 400);
  }
  for (const [path, method, status] of [['/', 'GET', 404], ['/v1/daily', 'GET', 405],
    ['/v1/daily?x=y', 'POST', 400], ['/v1/admin/daily', 'POST', 405]]) {
    assert.equal((await api.fetch(new Request('https://local.test' + path, { method }), env)).status, status);
  }
  env.ADMIN_TOKEN = undefined;
  assert.equal((await api.fetch(new Request('http://local.test/v1/admin/daily'), env)).status, 400);
  assert.equal((await query(env)).status, 503);
  env.DB = undefined;
  env.EDGE_LIMIT.limit = () => ({ success: false });
  assert.equal((await post(env, report())).status, 429);
  env.EDGE_LIMIT = undefined;
  const res = await post(env, report());
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { error: 'unavailable' });
});

test('eight independent SQLite connections race for the same key', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'world-telemetry-test-'));
  const file = join(dir, 'test.db');
  const env = environment(localD1(file));
  const workers = [];
  t.after(async () => {
    await Promise.all(workers.map(w => w.terminate()));
    env.DB.sql.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const workerData = { file, key: randomUUID(), report: report({ world_active: 1, dance_start: 7 }) };
  await Promise.all(Array.from({ length: 8 }, async () => {
    const w = new Worker(new URL('./concurrent-writer.js', import.meta.url), { workerData });
    workers.push(w);
    await once(w, 'message');
  }));
  await Promise.all(workers.map(async w => {
    const reply = once(w, 'message');
    w.postMessage('go');
    assert.deepEqual(await reply, [200]);
  }));
  const { hosts } = await (await query(env)).json();
  assert.equal(hosts.cortico.dau, 1);
  assert.deepEqual(hosts.cortico.metrics.dance_start, { installs: 1, frequency: 7 });
});

test('a failed aggregate statement rolls back the receipt and allows retry', async () => {
  const env = environment();
  const a = report({ world_active: 1, window_test: 1 });
  const key = randomUUID();
  env.DB.sql.exec("CREATE TRIGGER fail BEFORE INSERT ON daily_metrics BEGIN SELECT RAISE(ABORT, 'synthetic failure'); END");
  assert.equal((await post(env, a, key)).status, 503);
  for (const table of ['receipts', 'daily_totals', 'daily_metrics']) {
    assert.equal(env.DB.sql.prepare('SELECT count(*) n FROM ' + table).get().n, 0);
  }
  env.DB.sql.exec('DROP TRIGGER fail');
  assert.equal((await post(env, a, key)).status, 200);
});

test('per-host cap preserves existing ACKs and conflicts; age guard and cron bound storage', async () => {
  const env = environment();
  const key = randomUUID();
  const a = report({ world_active: 1 });
  for (let i = 0; i < 250; ++i) assert.equal((await post(env, a, i ? randomUUID() : key)).status, 200);
  assert.equal((await post(env, a)).status, 429);
  assert.equal((await post(env, a, key)).status, 200);
  assert.equal((await post(env, report({}), key)).status, 409);
  assert.equal((await post(env, { ...a, host: 'other' })).status, 200);
  const db = env.DB.sql;
  const old = utcDay(Date.now(), -92);
  db.prepare('UPDATE receipts SET day=?').run(utcDay(Date.now(), -4));
  db.prepare('INSERT INTO daily_totals VALUES (?, ?, 1, 1)').run(old, 'other');
  db.prepare("INSERT INTO daily_metrics VALUES (?, 'other', 'dance_start', 1, 2)").run(old);
  assert.equal((await post(env, report({}, -2))).status, 429);
  await api.scheduled({}, env);
  assert.equal(db.prepare('SELECT count(*) n FROM receipts').get().n, 0);
  assert.equal(db.prepare('SELECT count(*) n FROM daily_metrics').get().n, 0);
  assert.equal(db.prepare('SELECT count(*) n FROM daily_totals').get().n, 2);
  assert.equal((await post(env, report({}, -2))).status, 200);
});
