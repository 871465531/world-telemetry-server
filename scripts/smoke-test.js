import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { utcDay } from '../src/schema.js';

export async function smoke(origin, token, send = fetch) {
  if (!/^https:\/\/world-telemetry-test-2026120[23]\.[a-z0-9-]+\.workers\.dev$/.test(origin ?? '')) {
    throw new Error('Expected the exact verified test workers.dev HTTPS origin');
  }
  if (!/^[a-f0-9]{64}$/.test(token ?? '')) throw new Error('Missing test-only admin credential');
  const day = utcDay(Date.now(), -1);
  const key = randomUUID();
  const report = { schemaVersion: 1, host: 'other', day, counts: { world_active: 1, dance_start: 4 } };
  const get = (path, options = {}) => send(origin + path, {
    ...options, redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(10000),
  });
  const query = '/v1/admin/daily?day=' + day;
  const adminRead = async () => {
    const res = await get(query, { headers: { Authorization: 'Bearer ' + token } });
    assert.equal(res.status, 200);
    return (await res.json()).hosts.other;
  };
  const write = data => get('/v1/daily', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify(data),
  });
  assert.equal((await get(query)).status, 401);
  assert.equal((await get(query, { headers: { Authorization: 'Bearer invalid' } })).status, 401);
  const before = await adminRead();
  assert.equal((await write({ ...report, extra: 1 })).status, 400);
  assert.equal((await write({ ...report, schemaVersion: 2 })).status, 422);
  await Promise.all(Array.from({ length: 4 }, async () => {
    const res = await write(report);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { accepted: true });
  }));
  assert.equal((await write({ ...report, counts: {} })).status, 409);
  const after = await adminRead();
  assert.equal(after.dau, before.dau + 1);
  assert.equal(after.metrics.dance_start.installs, before.metrics.dance_start.installs + 1);
  assert.equal(after.metrics.dance_start.frequency, before.metrics.dance_start.frequency + 4);
  const keyHash = createHash('sha256').update(JSON.stringify(['key', day, key])).digest('hex');
  return { day, keyHash };
}
