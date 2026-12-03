import { createHash } from 'node:crypto';
import { HOSTS, METRICS, OUTCOMES, HttpError, utcDay } from './schema.js';

const hash = value => createHash('sha256').update(value).digest('hex');

export async function ingest(db, report, key, now) {
  const { day, host, counts } = report;
  const keyHash = hash(JSON.stringify(['key', day, key]));
  const entries = Object.keys(counts).sort().map(name => [name, counts[name]]);
  const payloadHash = hash(JSON.stringify(['report', key, 1, host, day, entries]));
  const frequencies = Object.fromEntries(entries.filter(([name]) => name !== 'world_active'));
  if (OUTCOMES.some(name => Object.hasOwn(counts, name))) {
    frequencies.model_import = counts['model_import.attempt'] ?? 0;
  }

  // D1 batch is a single serializable write transaction. Only the first
  // admission can see pending=1, including when an ACK is lost in transit.
  const pending = 'day = ? AND key_hash = ? AND pending = 1';
  const result = await db.batch([
    db.prepare(`INSERT INTO receipts(day, key_hash, payload_hash, pending)
      SELECT ?, ?, ?, 1 WHERE
        COALESCE((SELECT reports FROM daily_totals WHERE day = ? AND host = ?), 0) < 250
        AND NOT EXISTS (SELECT 1 FROM receipts WHERE day < ?)
        AND NOT EXISTS (SELECT 1 FROM daily_totals WHERE day < ?)
      ON CONFLICT(day, key_hash) DO NOTHING`).bind(day, keyHash, payloadHash, day, host, utcDay(now, -3), utcDay(now, -91)),
    db.prepare(`INSERT INTO daily_totals(day, host, reports, dau)
      SELECT ?, ?, 1, ? FROM receipts WHERE ${pending}
      ON CONFLICT(day, host) DO UPDATE SET reports = reports + 1, dau = dau + excluded.dau`)
      .bind(day, host, counts.world_active ?? 0, day, keyHash),
    db.prepare(`INSERT INTO daily_metrics(day, host, metric, installs, frequency)
      SELECT ?, ?, key, 1, value FROM json_each(?)
      WHERE EXISTS (SELECT 1 FROM receipts WHERE ${pending})
      ON CONFLICT(day, host, metric) DO UPDATE SET
        installs = installs + 1, frequency = frequency + excluded.frequency`)
      .bind(day, host, JSON.stringify(frequencies), day, keyHash),
    db.prepare(`UPDATE receipts SET pending = 0 WHERE ${pending}`).bind(day, keyHash),
    db.prepare('SELECT payload_hash FROM receipts WHERE day = ? AND key_hash = ?').bind(day, keyHash),
  ]);
  const receipt = result[4].results[0];
  if (!receipt) throw new HttpError(429, 'capacity');
  if (receipt.payload_hash !== payloadHash) throw new HttpError(409, 'key_conflict');
}

export async function daily(db, day) {
  const [totals, metrics] = await db.batch([
    db.prepare('SELECT host, dau FROM daily_totals WHERE day = ?').bind(day),
    db.prepare('SELECT host, metric, installs, frequency FROM daily_metrics WHERE day = ?').bind(day),
  ]);
  const hosts = Object.fromEntries(HOSTS.map(host => [host, {
    dau: 0, metrics: Object.fromEntries(METRICS.map(key => [key, { installs: 0, frequency: 0 }])),
  }]));
  for (const row of totals.results) hosts[row.host].dau = row.dau;
  for (const row of metrics.results) hosts[row.host].metrics[row.metric] = { installs: row.installs, frequency: row.frequency };
  return { day, hosts };
}

export function prune(db, now) {
  // Primary keys start with day. Cascading totals deletion removes metrics.
  return db.batch([
    db.prepare('DELETE FROM receipts WHERE day < ?').bind(utcDay(now, -2)),
    db.prepare('DELETE FROM daily_totals WHERE day < ?').bind(utcDay(now, -90)),
  ]);
}
