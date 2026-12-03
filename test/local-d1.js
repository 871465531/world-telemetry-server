import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { utcDay } from '../src/schema.js';
import worker from '../src/worker.js';
import { randomBytes, randomUUID } from 'node:crypto';

// Execute the Worker's actual bound SQL and migration. Match D1.batch's
// transaction boundary; SQLite's write lock also serializes other connections.
export function localD1(path = ':memory:', migrate = true) {
  const sql = new DatabaseSync(path);
  sql.exec('PRAGMA busy_timeout=10000; PRAGMA foreign_keys=ON');
  if (migrate) sql.exec(readFileSync(new URL('../migrations/0001_daily_usage.sql', import.meta.url), 'utf8'));
  return {
    sql,
    prepare(text) { return { bind: (...args) => ({ text, args }) }; },
    async batch(statements) {
      sql.exec('BEGIN IMMEDIATE');
      try {
        const data = statements.map(({ text, args }) => ({ results: sql.prepare(text).all(...args) }));
        sql.exec('COMMIT');
        return data;
      } catch (error) {
        sql.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

export function environment(db = localD1()) {
  return { DB: db, EDGE_LIMIT: { limit: async () => ({ success: true }) }, ADMIN_TOKEN: randomBytes(32).toString('hex') };
}

export function report(counts = { world_active: 1 }, offset = -1) {
  return { schemaVersion: 1, host: 'cortico', day: utcDay(Date.now(), offset), counts };
}

export function post(env, data, key = randomUUID(), extraHeaders = {}, raw = false) {
  return worker.fetch(new Request('https://local.test/v1/daily', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key, ...extraHeaders },
    body: raw ? data : JSON.stringify(data), duplex: 'half',
  }), env);
}

export function query(env, day = utcDay(Date.now(), -1), token = env.ADMIN_TOKEN) {
  return worker.fetch(new Request('https://local.test/v1/admin/daily?day=' + day, {
    headers: { Authorization: 'Bearer ' + token },
  }), env);
}
