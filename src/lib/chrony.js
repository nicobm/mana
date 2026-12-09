// @ts-check

import van from '../vendor/van.js';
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
/** @type {import('../vendor/van.js').State<{ running: boolean, version: string }>} */
export const chronyStatus = van.state({ running: false, version: '' });
/** @type {import('../vendor/van.js').State<boolean>} */
export const chronySystemNtp = van.state(false);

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

/** @returns {void} */
function loadDemo() {
  const pools = ['openwrt.pool.ntp.org', 'time.example.net'];
  const count = 1 + Math.floor(Math.random() * 2);
  const sources = /** @type {ChronySource[]} */ (Array.from({ length: count }, (_, index) => ({
    key: `demo_pool_${index}`,
    type: 'pool',
    hostname: `${index + 1}.${pools[Math.floor(Math.random() * pools.length)]}`,
    enabled: true,
    iburst: true,
    nts: false,
    prefer: false,
  })));

  if (Math.random() > 0.35) {
    sources.push({
      key: 'demo_nts',
      type: 'server',
      hostname: 'time.example.net',
      enabled: true,
      iburst: true,
      nts: true,
      prefer: Math.random() > 0.5,
    });
  }

  chronySources.val = sources;
  chronyStatus.val = {
    running: Math.random() > 0.15,
    version: `4.${Math.floor(Math.random() * 4) + 2}.${Math.floor(Math.random() * 9)}`,
  };
  chronySystemNtp.val = Math.random() > 0.3;
}

/** @returns {Promise<void>} */
export async function loadChrony() {
  if (chronyLoaded.val) {
    await refreshChronyStatus();
    return;
  }

  chronyError.val = '';

  try {
    if (demoMode) {
      loadDemo();
      chronyLoaded.val = true;
      return;
    }

    const configReply = await call('uci', 'get', { config: CHRONY_CONFIG });
    const values = configReply?.values ?? {};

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

    chronyLoaded.val = true;
  } catch (error) {
    chronyError.val = error instanceof Error ? error.message : String(error);
  }
}
