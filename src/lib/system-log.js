// @ts-check

import van from '../vendor/van.js';
import { demoMode } from './demo.js';
import { call } from './rpc.js';

export const LOG_MAX_LINES = 400;

/** @typedef {'emerg' | 'alert' | 'crit' | 'err' | 'warn' | 'notice' | 'info' | 'debug'} LogSeverity */

/**
 * @typedef {object} LogEntry
 * @property {number} time
 * @property {number} priority
 * @property {string} facility
 * @property {LogSeverity} severity
 * @property {string} msg
 */

const FACILITIES = [
  'kern',
  'user',
  'mail',
  'daemon',
  'auth',
  'syslog',
  'lpr',
  'news',
  'uucp',
  'cron',
  'authpriv',
  'ftp',
  'ntp',
  'security',
  'console',
  'cron',
  'local0',
  'local1',
  'local2',
  'local3',
  'local4',
  'local5',
  'local6',
  'local7',
];

const SEVERITIES = ['emerg', 'alert', 'crit', 'err', 'warn', 'notice', 'info', 'debug'];

export const logLoaded = van.state(false);
export const logLoading = van.state(false);
/** @type {import('../vendor/van.js').State<string>} */
export const logError = van.state('');
/** @type {import('../vendor/van.js').State<LogEntry[]>} */
export const logEntries = van.state([]);
export const logUpdatedAt = van.state(0);

let lastSignature = '';

/**
 * @param {unknown} value
 * @returns {string}
 */
function text(value) {
  if (Array.isArray(value)) return text(value[0]);
  return value == null ? '' : String(value);
}

/**
 * @param {unknown} value
 * @returns {number}
 */
function numberValue(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Turn one ubus log.read entry into a structured row.
 *
 * @param {any} raw
 * @returns {LogEntry | null}
 */
function parseEntry(raw) {
  if (typeof raw === 'string') {
    const match = raw.match(
      /^(?:\[[^\]]+\]\s*)?(?:(\w+)\.(\w+):\s*)?([\s\S]*)$/,
    );

    if (!match) return null;

    const facility = match[1] || 'syslog';
    const severity = /** @type {LogSeverity} */ (
      SEVERITIES.includes(match[2]) ? match[2] : 'info'
    );

    return {
      time: Date.now(),
      priority: FACILITIES.indexOf(facility) * 8 + SEVERITIES.indexOf(severity),
      facility,
      severity,
      msg: match[3] || raw,
    };
  }

  if (!raw || typeof raw !== 'object') return null;

  const priority = numberValue(raw.priority);
  const facility = FACILITIES[Math.floor(priority / 8)] ?? 'syslog';
  const severity = /** @type {LogSeverity} */ (
    SEVERITIES[priority % 8] ?? 'info'
  );
  const time = numberValue(raw.time) || Date.now();
  const msg = text(raw.msg) || text(raw.message) || text(raw.line);

  if (!msg) return null;

  return { time, priority, facility, severity, msg };
}

/**
 * @param {any} reply
 * @returns {LogEntry[]}
 */
function parseReply(reply) {
  const list = Array.isArray(reply?.log)
    ? reply.log
    : Array.isArray(reply)
      ? reply
      : [];

  return /** @type {LogEntry[]} */ (
    list
      .map(parseEntry)
      .filter((/** @type {LogEntry | null} */ entry) => Boolean(entry))
      .slice(-LOG_MAX_LINES)
  );
}

/** @returns {Promise<void>} */
export async function loadSystemLog() {
  if (logLoading.val) return;

  logLoading.val = true;
  logError.val = '';

  try {
    if (demoMode) {
      const reply = await call('log', 'read', {
        lines: LOG_MAX_LINES,
        stream: false,
        oneshot: true,
      });
      updateEntries(parseReply(reply));
      logLoaded.val = true;
      logUpdatedAt.val = Date.now();
      return;
    }

    const reply = await call('log', 'read', {
      lines: LOG_MAX_LINES,
      stream: false,
      oneshot: true,
    });

    updateEntries(parseReply(reply));
    logLoaded.val = true;
    logUpdatedAt.val = Date.now();
  } catch (error) {
    logError.val = error instanceof Error ? error.message : String(error);
  } finally {
    logLoading.val = false;
  }
}

/**
 * @param {LogEntry[]} entries
 * @returns {void}
 */
function updateEntries(entries) {
  const signature = entries.map((entry) => `${entry.time}|${entry.priority}|${entry.msg}`).join('\n');

  if (signature === lastSignature) return;

  lastSignature = signature;
  logEntries.val = entries;
}
