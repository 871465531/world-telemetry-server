export const HOSTS = ['cortico', 'other'];
export const FEATURES = ['motion_preview', 'pack_import', 'dance_start', 'pendant_attach', 'window_test'];
export const OUTCOMES = ['attempt', 'success', 'input', 'io', 'other'].map(o => 'model_import.' + o);
export const METRICS = [...FEATURES, ...OUTCOMES, 'model_import'];
const counters = new Set(['world_active', ...FEATURES, ...OUTCOMES]);
const fields = ['schemaVersion', 'host', 'day', 'counts'];

export class HttpError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
  }
}

export function utcDay(now, offset = 0) {
  return new Date(now + offset * 86400000).toISOString().slice(0, 10);
}

export function validDay(day, now, oldest) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const t = Date.parse(day + 'T00:00:00Z');
  return Number.isFinite(t) && utcDay(t) === day && day >= utcDay(now, -oldest) && day < utcDay(now);
}

function record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function parseReport(text, now) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new HttpError(400, 'invalid_json');
  }
  // JSON.parse resolves duplicate members before returning. Scan valid JSON
  // string tokens so escaped spellings of an existing name cannot overwrite it.
  const members = [];
  for (const token of text.matchAll(/"(?:\\.|[^"\\])*"(\s*:)?|[{}]|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g)) {
    if (token[0] === '{') members.push(new Set());
    else if (token[0] === '}') members.pop();
    else if (token[1]) {
      const name = JSON.parse(token[0].slice(0, -token[1].length));
      const names = members.at(-1);
      if (names.has(name)) throw new HttpError(400, 'duplicate_field');
      names.add(name);
    } else if (token[2] && /[.eE]/.test(token[2])) {
      // A wire fraction very close to an integer can round to it in JS.
      // Test integrality on the original decimal digits, including exponents.
      const [mantissa, exponent = '0'] = token[2].split(/[eE]/);
      const decimals = mantissa.split('.')[1]?.length ?? 0;
      const zeros = mantissa.replace('.', '').match(/0*$/)[0].length;
      if (Number(exponent) + zeros < decimals) throw new HttpError(422, 'invalid_integer');
    }
  }
  if (!record(data) || Object.keys(data).length !== fields.length || !fields.every(k => Object.hasOwn(data, k))) {
    throw new HttpError(400, 'invalid_fields');
  }
  if (data.schemaVersion !== 1) throw new HttpError(422, 'unsupported_version');
  if (!HOSTS.includes(data.host)) throw new HttpError(422, 'invalid_host');
  if (!validDay(data.day, now, 2)) throw new HttpError(422, 'invalid_day');
  if (!record(data.counts)) throw new HttpError(422, 'invalid_counts');
  for (const [key, value] of Object.entries(data.counts)) {
    if (!counters.has(key) || !Number.isSafeInteger(value) || value < 1 || value > (key === 'world_active' ? 1 : 65535)) {
      throw new HttpError(422, 'invalid_counts');
    }
  }
  return data;
}
