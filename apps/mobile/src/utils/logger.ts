type LogLevel = 'debug' | 'info' | 'warn' | 'error';
type LogValue = string | number | boolean | null | undefined;
export type LogFields = Record<string, unknown>;

// Key words whose values must never reach logs: identity, location, schedule, age, safety and auth data.
const REDACTED_WORDS = new Set([
  'email',
  'name',
  'area',
  'address',
  'street',
  'lat',
  'lng',
  'lon',
  'latitude',
  'longitude',
  'location',
  'age',
  'dob',
  'interest',
  'interests',
  'feedback',
  'comment',
  'comments',
  'details',
  'block',
  'blocked',
  'password',
  'secret',
  'code',
  'otp',
  'phone',
]);
const REDACTED_PREFIXES = ['availab', 'coord', 'token', 'birth'];

const REDACTED = '[redacted]';

function keyWords(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function isRedactedKey(key: string): boolean {
  return keyWords(key).some(
    (word) => REDACTED_WORDS.has(word) || REDACTED_PREFIXES.some((p) => word.startsWith(p)),
  );
}

function isUserIdKey(key: string): boolean {
  const words = keyWords(key);
  return words.length >= 2 && words.at(-1) === 'id' && words.at(-2) === 'user';
}

function sanitizeValue(value: unknown): LogValue {
  if (value === null || value === undefined) return value;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'string') return value.length > 120 ? `${value.slice(0, 120)}…` : value;
  if (value instanceof Error) return value.name;
  // Objects and arrays may hide nested PII, so only their shape is logged.
  return Array.isArray(value) ? `[array(${value.length})]` : '[object]';
}

export function sanitizeLogFields(fields: LogFields = {}): Record<string, LogValue> {
  const out: Record<string, LogValue> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (isRedactedKey(key)) out[key] = REDACTED;
    else if (isUserIdKey(key) && typeof value === 'string') out[key] = hashId(value);
    else out[key] = sanitizeValue(value);
  }
  return out;
}

/** Short, non-reversible tag for correlating a user across log lines without logging the ID. */
export function hashId(id: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `u_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function write(level: LogLevel, event: string, fields?: LogFields) {
  if (level === 'debug' && !__DEV__) return;
  const payload = sanitizeLogFields(fields);
  const sink = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
  sink(`[bb:${level}] ${event}`, payload);
}

export const logger = {
  debug: (event: string, fields?: LogFields) => write('debug', event, fields),
  info: (event: string, fields?: LogFields) => write('info', event, fields),
  warn: (event: string, fields?: LogFields) => write('warn', event, fields),
  error: (event: string, fields?: LogFields) => write('error', event, fields),
};
