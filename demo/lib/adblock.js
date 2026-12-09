// @ts-check

import van from '../vendor/van.js';
import { demoMode } from './demo.js';
import { call } from './rpc.js';

export const ADBLOCK_CONFIG = 'adblock-fast';
export const ADBLOCK_SERVICE = 'adblock-fast';

/**
 * @typedef {'block' | 'allow'} AdblockAction
 *
 * @typedef {object} AdblockList
 * @property {string} key
 * @property {string} name
 * @property {string} url
 * @property {AdblockAction} action
 * @property {boolean} enabled
 * @property {number} size
 *
 * @typedef {object} AdblockSettings
 * @property {boolean} enabled
 * @property {string} dns
 * @property {string} forceDns
 * @property {string} verbosity
 * @property {string} led
 *
 * @typedef {object} AdblockStatus
 * @property {string} version
 * @property {string} state
 * @property {boolean} enabled
 * @property {boolean} running
 * @property {number} entries
 * @property {string} dns
 * @property {boolean} forceDnsActive
 * @property {number[]} forceDnsPorts
 */

const DEFAULT_SETTINGS = /** @type {AdblockSettings} */ ({
  enabled: true,
  dns: 'dnsmasq.servers',
  forceDns: '0',
  verbosity: '2',
  led: '',
});

const LIST_CATALOGUE = [
  ['Hagezi - Pro', 'https://raw.githubusercontent.com/hagezi/dns-blocklists/main/dnsmasq/pro.txt'],
  ['OISD - Big', 'https://big.oisd.nl/domainswild'],
  ['StevenBlack - Unified hosts', 'https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts'],
  ['1Hosts - Lite', 'https://raw.githubusercontent.com/badmojr/1Hosts/master/Lite/hosts.txt'],
  ['AdAway - Hosts', 'https://adaway.org/hosts.txt'],
  ['WinHelp2002 MVPS - Hosts', 'https://winhelp2002.mvps.org/hosts.txt'],
];

export const adblockLoaded = van.state(false);
/** @type {import('../vendor/van.js').State<string>} */
export const adblockError = van.state('');
/** @type {import('../vendor/van.js').State<AdblockSettings>} */
export const adblockSettings = van.state({ ...DEFAULT_SETTINGS });
/** @type {import('../vendor/van.js').State<AdblockList[]>} */
export const adblockLists = van.state([]);
/** @type {import('../vendor/van.js').State<string[]>} */
export const adblockAllowed = van.state([]);
/** @type {import('../vendor/van.js').State<string[]>} */
export const adblockBlocked = van.state([]);
/** @type {import('../vendor/van.js').State<AdblockStatus | null>} */
export const adblockStatus = van.state(null);
/** @type {import('../vendor/van.js').State<Record<string, any>>} */
export const adblockPlatform = van.state({});

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function truthy(value) {
  if (Array.isArray(value)) return truthy(value[0]);
  return value === true || value === 1 || value === '1' || value === 'on' || value === 'true';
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
 * @param {unknown} value
 * @returns {string[]}
 */
function listValue(value) {
  if (Array.isArray(value)) return value.map((item) => String(item)).filter(Boolean);
  if (value == null || value === '') return [];
  return [String(value)];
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
 * @param {unknown} value
 * @returns {AdblockAction}
 */
function actionValue(value) {
  return text(value) === 'allow' ? 'allow' : 'block';
}

/** @returns {Promise<void>} */
export async function refreshAdblockStatus() {
  if (demoMode) return;

  try {
    const reply = await call('luci.adblock-fast', 'getInitStatus', { name: ADBLOCK_SERVICE });
    const data = reply?.[ADBLOCK_SERVICE] ?? {};
    adblockPlatform.val = data.platform ?? {};
    adblockStatus.val = {
      version: text(data.version),
      state: text(data.status),
      enabled: truthy(data.enabled),
      running: Boolean(data.pid) || text(data.status) === 'statusSuccess',
      entries: numberValue(data.entries),
      dns: text(data.dns),
      forceDnsActive: Boolean(data.force_dns_active),
      forceDnsPorts: Array.isArray(data.force_dns_ports)
        ? data.force_dns_ports.map(numberValue)
        : [],
    };
  } catch {
    // The configured lists remain visible without the status helper.
  }
}

/** @returns {void} */
function loadDemo() {
  const chosen = [...LIST_CATALOGUE]
    .sort(() => Math.random() - 0.5)
    .slice(0, 2 + Math.floor(Math.random() * 4));
  const enabled = Math.random() > 0.2;

  adblockSettings.val = {
    ...DEFAULT_SETTINGS,
    enabled,
    forceDns: Math.random() > 0.4 ? '1' : '0',
    verbosity: String(Math.floor(Math.random() * 3)),
  };
  adblockLists.val = chosen.map(([name, url], index) => ({
    key: `demo_list_${index}`,
    name,
    url,
    action: 'block',
    enabled: enabled ? Math.random() > 0.25 : false,
    size: 200_000 + Math.floor(Math.random() * 8_000_000),
  }));

  if (enabled && !adblockLists.val.some((list) => list.enabled)) {
    adblockLists.val[0].enabled = true;
  }

  adblockAllowed.val = ['example.com', 'example.net'];
  adblockBlocked.val = ['ads.example.org', `tracker-${Math.random().toString(16).slice(2, 8)}.example.net`];
  const running = enabled && Math.random() > 0.15;
  adblockStatus.val = {
    version: `1.2.${Math.floor(Math.random() * 6)}-r${Math.floor(Math.random() * 9)}`,
    state: running ? 'statusSuccess' : 'statusStopped',
    enabled,
    running,
    entries: running ? 10_000 + Math.floor(Math.random() * 900_000) : 0,
    dns: 'dnsmasq.servers',
    forceDnsActive: adblockSettings.val.forceDns === '1',
    forceDnsPorts: [53, 853],
  };
  adblockPlatform.val = {
    dnsmasq_installed: true,
    dnsmasq_ipset_support: false,
    dnsmasq_nftset_support: true,
    smartdns_installed: false,
    unbound_installed: false,
    leds: [],
  };
}

/** @returns {Promise<void>} */
export async function loadAdblock() {
  if (adblockLoaded.val) {
    await refreshAdblockStatus();
    return;
  }

  adblockError.val = '';

  try {
    if (demoMode) {
      loadDemo();
      adblockLoaded.val = true;
      return;
    }

    const configReply = await call('uci', 'get', { config: ADBLOCK_CONFIG });
    const values = configReply?.values ?? {};

    let statusReply = null;
    try {
      statusReply = await call('luci.adblock-fast', 'getInitStatus', {
        name: ADBLOCK_SERVICE,
      });
    } catch {
      // The UCI lists still work if the status plugin is missing or older.
    }
    const configEntry =
      Object.entries(values).find(
        ([key, value]) =>
          key === 'config' ||
          key === '@config[0]' ||
          (value && typeof value === 'object' && 'dns' in value),
      ) ?? null;

    const config = configEntry?.[1] ?? {};

    adblockSettings.val = {
      enabled: config.enabled == null ? true : truthy(config.enabled),
      dns: text(config.dns) || DEFAULT_SETTINGS.dns,
      forceDns: text(config.force_dns) || '1',
      verbosity: text(config.verbosity) || '2',
      led: text(config.led),
    };

    adblockAllowed.val = listValue(config.allowed_domain);
    adblockBlocked.val = listValue(config.blocked_domain);

    const data = statusReply?.[ADBLOCK_SERVICE] ?? {};
    const sizes = new Map(
      (Array.isArray(data.file_url) ? data.file_url : []).map(
        (/** @type {{ url?: unknown, size?: unknown }} */ item) => [
          text(item.url),
          numberValue(item.size),
        ],
      ),
    );

    adblockStatus.val = {
      version: text(data.version),
      state: text(data.status),
      enabled: truthy(data.enabled),
      running: Boolean(data.pid) || text(data.status) === 'statusSuccess',
      entries: numberValue(data.entries),
      dns: text(data.dns),
      forceDnsActive: Boolean(data.force_dns_active),
      forceDnsPorts: Array.isArray(data.force_dns_ports)
        ? data.force_dns_ports.map(numberValue)
        : [],
    };
    adblockPlatform.val = data.platform ?? {};

    adblockLists.val = Object.entries(values)
      .filter(([, value]) => value && typeof value === 'object' && 'url' in value)
      .map(([key, value]) => ({
        key,
        name: text(value.name) || text(value.url),
        url: text(value.url),
        action: actionValue(value.action),
        enabled: value.enabled == null ? false : truthy(value.enabled),
        size: sizes.get(text(value.url)) ?? 0,
      }));

    adblockLoaded.val = true;
  } catch (error) {
    adblockError.val = error instanceof Error ? error.message : String(error);
  }
}
