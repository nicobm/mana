// @ts-check

import van from '../vendor/van.js';
import { markDemoChange, refreshChanges } from './changes.js';
import { demoMode } from './demo.js';
import { call } from './rpc.js';

export const CHRONY_CONFIG = 'chrony';

/** @typedef {'server' | 'pool' | 'peer'} ChronyType */

/**
 * @typedef {object} ChronySource
 * @property {string} key
 * @property {ChronyType} type
 * @property {string} hostname
 * @property {boolean} enabled
 * @property {boolean} iburst
 * @property {boolean} nts
 * @property {boolean} prefer
 */

export const chronyLoaded = van.state(false);
/** @type {import('../vendor/van.js').State<string>} */
export const chronyError = van.state('');
/** @type {import('../vendor/van.js').State<ChronySource[]>} */
export const chronySources = van.state([]);
export const chronyNts = van.state(true);
/** @type {import('../vendor/van.js').State<{ running: boolean, version: string }>} */
export const chronyStatus = van.state({ running: false, version: '' });
/** @type {import('../vendor/van.js').State<boolean>} */
export const chronySystemNtp = van.state(false);

/**
 * Enable or disable the built-in OpenWrt NTP client (sysntpd).
 *
 * @param {boolean} enabled
 * @returns {Promise<void>}
 */
export async function setSystemNtp(enabled) {
  if (demoMode) {
    await new Promise((resolve) => setTimeout(resolve, 350));
    chronySystemNtp.val = enabled;
    markDemoChange('system', [`uci set system.ntp.enabled='${enabled ? '1' : '0'}'`]);
    return;
  }

  await call('uci', 'set', {
    config: 'system',
    section: 'ntp',
    values: { enabled: enabled ? '1' : '0' },
  });
  await refreshChanges();

  await call('rc', 'init', {
    name: 'sysntpd',
    action: enabled ? 'enable' : 'disable',
  });
  await call('rc', 'init', {
    name: 'sysntpd',
    action: enabled ? 'start' : 'stop',
  });

  chronySystemNtp.val = enabled;
}

/** @returns {Promise<void>} */
export async function refreshChronyStatus() {
  if (demoMode) return;

  try {
    const reply = await call('service', 'list', { name: 'chronyd' });
    const instances = reply?.chronyd?.instances;
    chronyStatus.val = {
      ...chronyStatus.val,
      running: Boolean(instances && Object.keys(instances).length),
    };
  } catch {
    // Status is cosmetic; keep the last known value.
  }
}

/**
 * @param {'start' | 'stop' | 'restart'} action
 * @returns {Promise<void>}
 */
export async function runChronyAction(action) {
  if (demoMode) {
    await new Promise((resolve) => setTimeout(resolve, 400));
    chronyStatus.val = {
      ...chronyStatus.val,
      running: action !== 'stop',
    };
    return;
  }

  await call('rc', 'init', { name: 'chronyd', action });
  await new Promise((resolve) => setTimeout(resolve, 700));
  await refreshChronyStatus();
}

/**
 * @param {string} output
 * @returns {string}
 */
function versionOf(output) {
  const match = output.match(/version\s+([0-9][^\s]*)/i);
  return match ? match[1] : '';
}

/** @type {ChronySource[] | null} */
let baseline = null;

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function truthy(value) {
  if (Array.isArray(value)) return truthy(value[0]);
  return value === true || value === 1 || value === '1' || value === 'on';
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function text(value) {
  if (Array.isArray(value)) return text(value[0]);
  return value == null ? '' : String(value);
}

/**
 * @param {string} key
 * @param {Record<string, any>} value
 * @returns {ChronyType | null}
 */
function sourceType(key, value) {
  const declared = key.startsWith('@')
    ? key.slice(1).split('[')[0]
    : ['server', 'pool', 'peer'].includes(key)
      ? key
      : null;

  if (declared === 'server' || declared === 'pool' || declared === 'peer') {
    return declared;
  }

  if (!('hostname' in value)) return null;
  return value.maxsources != null ? 'pool' : 'server';
}

/**
 * @param {string | undefined} output
 * @returns {boolean}
 */
function detectNts(output) {
  if (!output) return true;
  return output.includes('+NTS');
}

/** @returns {void} */
export function captureChronyBaseline() {
  baseline = copySources();
}

/** @returns {ChronySource[]} */
function copySources() {
  return chronySources.val.map((source) => ({ ...source }));
}

/**
 * @returns {Promise<void>}
 */
export async function loadChrony() {
  if (chronyLoaded.val) return;

  chronyError.val = '';

  try {
    if (demoMode) {
      // A fresh install ships the OpenWrt pool; the page must expose it so it
      // can be deleted after a dedicated server is added.
      const suffix = Math.random().toString(16).slice(2, 8);
      const pool = 2;
      chronySources.val = [
        {
          key: `pool-${suffix}`,
          type: 'pool',
          hostname: `${pool}.openwrt.pool.ntp.org`,
          enabled: true,
          iburst: true,
          nts: false,
          prefer: false,
        },
      ];
      chronyNts.val = true;
      chronySystemNtp.val = true;
      chronyStatus.val = {
        running: true,
        version: `4.${Math.floor(Math.random() * 4) + 2}.${Math.floor(Math.random() * 9)}`,
      };
      captureChronyBaseline();
      chronyLoaded.val = true;
      return;
    }

    const configReply = await call('uci', 'get', { config: CHRONY_CONFIG });
    const values = configReply?.values ?? {};

    try {
      const versionReply = await call('file', 'exec', {
        command: '/usr/sbin/chronyd',
        params: ['-v'],
      });
      const output = String(versionReply?.stdout ?? '');
      chronyNts.val = detectNts(output);
      chronyStatus.val = { ...chronyStatus.val, version: versionOf(output) };
    } catch {
      // Keep NTS available by default if the version probe is not allowed.
      chronyNts.val = true;
    }

    await refreshChronyStatus();

    try {
      const systemReply = await call('uci', 'get', { config: 'system' });
      const ntp = systemReply?.values?.ntp;
      chronySystemNtp.val = ntp?.enabled == null ? true : truthy(ntp.enabled);
    } catch {
      chronySystemNtp.val = true;
    }

    chronySources.val = /** @type {ChronySource[]} */ (Object.entries(values)
      .map(([key, value]) => {
        if (!value || typeof value !== 'object') return null;
        const type = sourceType(key, value);
        if (!type) return null;

        return {
          key,
          type,
          hostname: text(value.hostname),
          enabled: !truthy(value.disabled),
          iburst: truthy(value.iburst),
          nts: truthy(value.nts),
          prefer: truthy(value.prefer),
        };
      })
      .filter((source) => Boolean(source && source.hostname)));

    captureChronyBaseline();
    chronyLoaded.val = true;
  } catch (error) {
    chronyError.val = error instanceof Error ? error.message : String(error);
  }
}

/**
 * @param {ChronySource} left
 * @param {ChronySource} right
 * @returns {boolean}
 */
function sameSource(left, right) {
  return (
    left.hostname === right.hostname &&
    left.type === right.type &&
    left.enabled === right.enabled &&
    left.iburst === right.iburst &&
    left.nts === right.nts &&
    left.prefer === right.prefer
  );
}

/**
 * @returns {Promise<boolean>}
 */
export async function saveChrony() {
  if (!baseline) return false;

  const previousByKey = new Map(baseline.map((source) => [source.key, source]));
  const currentByKey = new Map(chronySources.val.map((source) => [source.key, source]));
  const added = chronySources.val.filter((source) => !source.key);
  const removed = baseline.filter((source) => !currentByKey.has(source.key));
  const changed = chronySources.val.filter((source) => {
    if (!source.key) return false;
    const old = previousByKey.get(source.key);
    return old ? !sameSource(old, source) : false;
  });

  if (!added.length && !removed.length && !changed.length) return false;

  if (demoMode) {
    await new Promise((resolve) => setTimeout(resolve, 350));

    const lines = [];
    /** @param {string} prefix @param {any} source */
    const sourceLines = (prefix, source) => [
      `uci set ${prefix}.hostname='${source.hostname}'`,
      `uci set ${prefix}.iburst='${source.iburst ? '1' : '0'}'`,
      `uci set ${prefix}.nts='${source.nts ? '1' : '0'}'`,
      `uci set ${prefix}.prefer='${source.prefer ? '1' : '0'}'`,
      `uci set ${prefix}.disabled='${source.enabled ? '0' : '1'}'`,
    ];

    for (const source of removed) lines.push(`uci del chrony.${source.key}`);

    for (const source of changed) {
      lines.push(...sourceLines(`chrony.${source.key}`, source));
    }

    for (const source of added) {
      lines.push(
        `uci add chrony ${source.type} # =${source.hostname}`,
        ...sourceLines(`chrony.@${source.type}[-1]`, source),
      );
    }

    markDemoChange(CHRONY_CONFIG, lines);
    chronySources.val = chronySources.val.map((source, index) => ({
      ...source,
      key: source.key || `local_${index}`,
    }));
    captureChronyBaseline();
    return true;
  }

  for (const source of removed) {
    await call('uci', 'delete', { config: CHRONY_CONFIG, section: source.key });
  }

  for (const source of changed) {
    await call('uci', 'set', {
      config: CHRONY_CONFIG,
      section: source.key,
      values: sourceValues(source),
    });
  }

  for (const source of added) {
    const created = await call('uci', 'add', {
      config: CHRONY_CONFIG,
      type: source.type,
      values: sourceValues(source),
    });
    const key = created?.section;
    if (key) {
      chronySources.val = chronySources.val.map((item) =>
        item === source ? { ...item, key } : item,
      );
    }
  }

  if (chronySources.val.some((source) => source.nts)) {
    await ensureNtsSection();
  }

  await refreshChanges();
  captureChronyBaseline();
  return true;
}

/**
 * @param {ChronySource} source
 * @returns {Record<string, string>}
 */
function sourceValues(source) {
  return {
    hostname: source.hostname.trim(),
    disabled: source.enabled ? '0' : '1',
    iburst: source.iburst ? '1' : '0',
    ...(source.type === 'peer' ? {} : { nts: source.nts ? '1' : '0' }),
    prefer: source.prefer ? '1' : '0',
  };
}

/** @returns {Promise<void>} */
async function ensureNtsSection() {
  const reply = await call('uci', 'get', { config: CHRONY_CONFIG });
  const values = reply?.values ?? {};
  const exists = Object.keys(values).some(
    (key) => key === 'nts' || key.startsWith('@nts['),
  );

  if (!exists) {
    await call('uci', 'add', {
      config: CHRONY_CONFIG,
      type: 'nts',
      name: 'nts',
      values: { rtccheck: '1', systemcerts: '1' },
    });
  }
}

/** @returns {boolean} */
export function chronyHasChanges() {
  if (!baseline) return false;
  return JSON.stringify(chronySources.val) !== JSON.stringify(baseline);
}
