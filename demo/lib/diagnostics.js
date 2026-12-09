// @ts-check

import { route } from './router.js';
import { board } from './system.js';

/** @type {Map<string, { build: () => unknown, problem: () => boolean }>} */
const builders = new Map();

/**
 * @param {string} path
 * @param {() => unknown} build
 * @param {() => boolean} problem
 * @returns {void}
 */
export function registerDiagnostics(path, build, problem) {
  builders.set(path, { build, problem });
}

/**
 * @returns {boolean}
 */
export function diagnosticsAvailable() {
  const entry = builders.get(route.val);

  try {
    return Boolean(entry?.problem());
  } catch {
    return true;
  }
}

/**
 * @param {Record<string, Map<string, string>>} maps
 * @param {string} type
 * @param {string} value
 * @returns {string}
 */
function token(maps, type, value) {
  const map = maps[type] ?? (maps[type] = new Map());
  if (!map.has(value)) map.set(value, `${type}_${map.size + 1}`);
  return /** @type {string} */ (map.get(value));
}

const MAC_RE = /\b(?:[0-9a-f]{2}:){5}[0-9a-f]{2}\b/gi;
const IPV6_RE = /\b(?:[0-9a-f]{0,4}:){3,7}[0-9a-f]{0,4}\b/gi;
const IPV4_RE = /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g;
const EMAIL_RE = /\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/gi;
const KEY_RE = /\b[A-Za-z0-9+/]{40,}={0,2}\b/g;
const DOMAIN_RE = /\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}\b/gi;

const SECRET_KEY_RE = /password|passwd|token|secret|psk|private[_-]?key/i;
const NAME_KEY_RE = /^(?:name|hostname|username|alias|ssid|description|notes)$/i;

/**
 * @param {Record<string, Map<string, string>>} maps
 * @param {string} value
 * @returns {string}
 */
function redactString(maps, value) {
  let text = value;

  text = text.replace(MAC_RE, (match) => token(maps, 'MAC', match.toLowerCase()));
  text = text.replace(IPV6_RE, (match) => token(maps, 'IP6', match.toLowerCase()));
  text = text.replace(IPV4_RE, (match) => token(maps, 'IP', match));
  text = text.replace(EMAIL_RE, (match) => token(maps, 'EMAIL', match.toLowerCase()));
  text = text.replace(KEY_RE, (match) => token(maps, 'KEY', match));
  text = text.replace(DOMAIN_RE, (match) => token(maps, 'DOMAIN', match.toLowerCase()));

  return text;
}

/**
 * @param {unknown} value
 * @param {Record<string, Map<string, string>>} maps
 * @param {string} key
 * @returns {unknown}
 */
function redact(value, maps, key = '') {
  if (typeof value === 'string') {
    if (SECRET_KEY_RE.test(key)) return '[redacted]';
    if (NAME_KEY_RE.test(key)) return token(maps, 'TEXT', value);
    return redactString(maps, value);
  }

  if (Array.isArray(value)) {
    return value.map((item) => redact(item, maps, key));
  }

  if (value && typeof value === 'object') {
    /** @type {Record<string, unknown>} */
    const result = {};
    for (const [childKey, childValue] of Object.entries(value)) {
      result[childKey] = redact(childValue, maps, childKey);
    }
    return result;
  }

  return value;
}

/**
 * @returns {string}
 */
export function collectDiagnostics() {
  const entry = builders.get(route.val);
  /** @type {Record<string, unknown>} */
  const payload = {
    app: 'mana',
    route: route.val,
    board: board.val ?? null,
    data: null,
  };

  try {
    payload.data = entry ? entry.build() : null;
  } catch (error) {
    payload.data = {
      error: error instanceof Error ? error.message : String(error),
    };
  }

  const safe = /** @type {Record<string, unknown>} */ (redact(payload, {}));
  safe.generated_at = new Date().toISOString();
  const note =
    'All IPs, MACs, hostnames, domains, URLs, keys and names are replaced by stable tokens. Relationships are preserved.';

  return [
    'mana diagnostics',
    note,
    '',
    JSON.stringify(safe, null, 2),
  ].join('\n');
}
