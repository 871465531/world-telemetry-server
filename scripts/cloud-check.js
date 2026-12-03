import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { smoke } from './smoke-test.js';

const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
const account = process.env.CLOUDFLARE_ACCOUNT_ID || 'YOUR_ACCOUNT_ID';
const prodId = process.env.PRODUCTION_D1_UUID || 'YOUR_D1_UUID';
const mode = process.argv[2] ?? 'production';
assert.ok(['production', 'prepare-test', 'verify-test', 'smoke-test'].includes(mode), 'Unknown inspection mode');
const production = mode === 'production';
const database = production ? 'world-analytics' : 'world-analytics-test-20261202';
const worker = production ? 'world-telemetry' : 'world-telemetry-test-20261202';
process.env.CLOUDFLARE_ACCOUNT_ID = account;
process.env.WRANGLER_SEND_METRICS = 'false';
process.env.CI = 'true';
const adminToken = mode === 'smoke-test' ? process.env.WORLD_TEST_ADMIN_TOKEN : undefined;
delete process.env.WORLD_TEST_ADMIN_TOKEN;

function readCloud(...args) {
  // Use npx.cmd's JS entry on Windows so SQL and names never enter a shell.
  const windows = process.platform === 'win32';
  const prefix = windows ? [join(dirname(process.execPath), 'node_modules/npm/bin/npx-cli.js')] : [];
  const r = spawnSync(windows ? process.execPath : 'npx', [...prefix, '--yes', 'wrangler', ...args, '--json'], {
    encoding: 'utf8', timeout: 60000, windowsHide: true, maxBuffer: 1024 * 1024,
  });
  // Raw metadata may contain author details and plaintext configuration.
  if (r.status !== 0) throw new Error('Wrangler read failed: ' + args.slice(0, 2).join(' '));
  try { return JSON.parse(r.stdout); }
  catch { throw new Error('Unexpected Wrangler output format'); }
}

const db = readCloud('d1', 'info', database);
assert.equal(db.name, database);
assert.match(db.uuid, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
assert.equal(production, db.uuid === prodId, 'D1 isolation check failed');
console.log('Account %s | D1 %s %s', account, database, db.uuid);

if (mode === 'prepare-test') {
  const config = JSON.parse(readFileSync('wrangler.test.example.json', 'utf8'));
  assert.equal(config.account_id, account);
  assert.equal(config.name, worker);
  assert.equal(config.d1_databases.length, 1);
  assert.equal(config.d1_databases[0].binding, 'DB');
  assert.equal(config.d1_databases[0].database_name, database);
  config.d1_databases[0].database_id = db.uuid;
  writeFileSync('wrangler.test.json', JSON.stringify(config, null, 2) + '\n');
  console.log('Prepared local test configuration.');
} else {
  const deployment = readCloud('deployments', 'status', '--name', worker);
  assert.ok(deployment.versions.length);
  for (const live of deployment.versions) {
    const version = readCloud('versions', 'view', live.version_id, '--name', worker);
    assert.equal(version.id, live.version_id);
    const bindings = version.resources.bindings;
    const databases = bindings.filter(b => b.type === 'd1');
    console.log('Worker %s | version %s | traffic %d%%', worker, version.id, live.percentage);
    if (!databases.length) console.log('No D1 binding on this version.');
    for (const binding of databases) console.log('D1 binding %s %s', binding.name, binding.id);
    if (!production) {
      assert.equal(live.percentage, 100);
      assert.equal(databases.length, 1);
      assert.equal(databases[0].name, 'DB');
      assert.equal(databases[0].id, db.uuid);
      assert.ok(bindings.some(b => b.name === 'EDGE_LIMIT' && b.type === 'ratelimit'));
      assert.ok(bindings.some(b => b.name === 'ADMIN_TOKEN' && b.type === 'secret_text'));
    }
  }
  if (mode === 'smoke-test') {
    const { day, keyHash } = await smoke(process.env.WORLD_TEST_ORIGIN, adminToken);
    assert.match(day, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(keyHash, /^[a-f0-9]{64}$/);
    const sql = `SELECT COUNT(*) AS n FROM receipts WHERE day='${day}' AND key_hash='${keyHash}' AND pending=0`;
    const [readback] = readCloud('d1', 'execute', database, '--remote', '--command', sql);
    assert.equal(readback.results[0].n, 1);
    console.log('Passed live binding, HTTPS acceptance, auth and direct remote test D1 readback.');
  }
}
