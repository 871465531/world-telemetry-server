import { timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { HttpError, parseReport, validDay } from './schema.js';
import { daily, ingest, prune } from './store.js';

const maxBytes = 2048;
const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const json = (value, status = 200, headers = {}) => Response.json(value, {
  status, headers: { 'Cache-Control': 'no-store', ...headers },
});

async function readBody(request) {
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('Content-Type') ?? '') ||
      !['identity', null].includes(request.headers.get('Content-Encoding'))) {
    throw new HttpError(415, 'unsupported_media');
  }
  const length = request.headers.get('Content-Length');
  if (length !== null && !/^\d+$/.test(length)) throw new HttpError(400, 'invalid_length');
  if (length !== null && Number(length) > maxBytes) throw new HttpError(413, 'too_large');
  if (!request.body) throw new HttpError(400, 'invalid_json');
  const reader = request.body.getReader();
  const bytes = new Uint8Array(maxBytes);
  let size = 0;
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new HttpError(408, 'body_timeout')), 5000);
  });
  async function read() {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value.byteLength > maxBytes - size) throw new HttpError(413, 'too_large');
      bytes.set(value, size);
      size += value.byteLength;
    }
  }
  try {
    await Promise.race([read(), timeout]);
    if (length !== null && size !== Number(length)) throw new HttpError(400, 'invalid_length');
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size));
  } catch (error) {
    void reader.cancel().catch(() => {});
    throw error instanceof HttpError ? error : new HttpError(400, 'invalid_body');
  } finally {
    clearTimeout(timer);
  }
}

async function limit(env, key) {
  if (!(await env.EDGE_LIMIT.limit({ key })).success) throw new HttpError(429, 'rate_limited');
}

function authenticate(request, env) {
  if (typeof env.ADMIN_TOKEN !== 'string' || !/^[a-f0-9]{64}$/.test(env.ADMIN_TOKEN)) {
    throw new HttpError(503, 'unavailable');
  }
  const match = /^Bearer ([a-f0-9]{64})$/i.exec(request.headers.get('Authorization') ?? '');
  if (!match || !timingSafeEqual(Buffer.from(match[1]), Buffer.from(env.ADMIN_TOKEN))) {
    throw new HttpError(401, 'unauthorized');
  }
}

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      if (url.protocol !== 'https:') throw new HttpError(400, 'https_required');
      const write = url.pathname === '/v1/daily';
      if (!write && url.pathname !== '/v1/admin/daily') throw new HttpError(404, 'not_found');
      const method = write ? 'POST' : 'GET';
      if (request.method !== method) return json({ error: 'method' }, 405, { Allow: method });
      await limit(env, write ? 'daily-write' : 'daily-query');
      if (write) {
        if (url.search) throw new HttpError(400, 'invalid_query');
        const key = request.headers.get('Idempotency-Key');
        if (!uuidV4.test(key ?? '')) throw new HttpError(400, 'invalid_key');
        const body = await readBody(request);
        const now = Date.now();
        await ingest(env.DB, parseReport(body, now), key, now);
        return json({ accepted: true });
      }
      authenticate(request, env);
      const day = url.searchParams.get('day');
      if (url.searchParams.size !== 1 || !validDay(day, Date.now(), 90)) throw new HttpError(400, 'invalid_query');
      return json(await daily(env.DB, day));
    } catch (error) {
      if (!(error instanceof HttpError)) return json({ error: 'unavailable' }, 503);
      const headers = {};
      if (error.status === 429) headers['Retry-After'] = '60';
      if (error.status === 401) headers['WWW-Authenticate'] = 'Bearer';
      return json({ error: error.message }, error.status, headers);
    }
  },
  async scheduled(_event, env) {
    await prune(env.DB, Date.now());
  },
};
