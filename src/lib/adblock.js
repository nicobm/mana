// @ts-check

import van from '../vendor/van.js';
import { markDemoChange, refreshChanges } from './changes.js';
import { demoMode } from './demo.js';
import { call } from './rpc.js';

export const ADBLOCK_CONFIG = 'adblock-fast';
export const ADBLOCK_SERVICE = 'adblock-fast';

/**
 * @typedef {'block' | 'allow'} AdblockAction
 *
 * @typedef {object} AdblockList
 * @property {string} key UCI section name, empty for a list added locally.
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

const DEMO_LISTS = /** @type {AdblockList[]} */ ([
  {
    key: 'hagezi_pro',
    name: 'Hagezi - Pro',
    url: 'https://raw.githubusercontent.com/hagezi/dns-blocklists/main/dnsmasq/pro.txt',
    action: 'block',
    enabled: false,
    size: 4445962,
  },
  {
    key: 'adguard_cname_trackers',
    name: 'AdguardTeam - CNAME Trackers',
    url: 'https://raw.githubusercontent.com/AdguardTeam/cname-trackers/master/data/combined_disguised_trackers_justdomains.txt',
    action: 'block',
    enabled: false,
    size: 6239027,
  },
  {
    key: 'oisd_big',
    name: 'OISD - Big',
    url: 'https://big.oisd.nl/domainswild',
    action: 'block',
    enabled: false,
    size: 6165627,
  },
  {
    key: 'stevenblack_unified',
    name: 'StevenBlack - Unified hosts',
    url: 'https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts',
    action: 'block',
    enabled: false,
    size: 4791992,
  },
  {
    key: '1hosts_lite',
    name: '1Hosts - Lite',
    url: 'https://raw.githubusercontent.com/badmojr/1Hosts/master/Lite/hosts.txt',
    action: 'block',
    enabled: false,
    size: 2789212,
  },
  {
    key: 'bongochong_combined',
    name: 'Bongochong - Combined Privacy Block Lists (TLD Optimized)',
    url: 'https://raw.githubusercontent.com/bongochong/CombinedPrivacyBlockLists/master/NoFormatting/cpbl-opt.txt',
    action: 'block',
    enabled: false,
    size: 2610954,
  },
  {
    key: 'cert_polska',
    name: 'CERT Polska - Dangerous Websites',
    url: 'https://hole.cert.pl/domains/domains_hosts.txt',
    action: 'block',
    enabled: false,
    size: 2726298,
  },
  {
    key: 'kboghaddy_youtube',
    name: 'Kboghaddy - YouTube Ads DNS',
    url: 'https://raw.githubusercontent.com/kboghdady/youTube_ads_4_pi-hole/master/youtubelist.txt',
    action: 'block',
    enabled: false,
    size: 552980,
  },
  {
    key: 'adguard_cname_clickthroughs',
    name: 'AdguardTeam - CNAME Clickthroughs',
    url: 'https://raw.githubusercontent.com/AdguardTeam/cname-trackers/master/data/combined_disguised_clickthroughs_justdomains.txt',
    action: 'block',
    enabled: false,
    size: 362168,
  },
  {
    key: 'someonewhocares',
    name: 'SomeoneWhoCares - Hosts',
    url: 'https://someonewhocares.org/hosts/hosts',
    action: 'block',
    enabled: false,
    size: 394854,
  },
  {
    key: 'winhelp2002',
    name: 'WinHelp2002 MVPS - Hosts',
    url: 'https://winhelp2002.mvps.org/hosts.txt',
    action: 'block',
    enabled: false,
    size: 334858,
  },
  {
    key: 'adaway',
    name: 'AdAway - Hosts',
    url: 'https://adaway.org/hosts.txt',
    action: 'block',
    enabled: false,
    size: 243456,
  },
]);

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

/** @type {{settings: AdblockSettings, lists: AdblockList[], allowed: string[], blocked: string[]} | null} */
let baseline = null;
let settingsKey = 'config';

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

/**
 * @returns {string}
 */
function freeze() {
  return JSON.stringify({
    settings: adblockSettings.val,
    lists: adblockLists.val,
    allowed: adblockAllowed.val,
    blocked: adblockBlocked.val,
  });
}

/** @returns {void} */
export function captureAdblockBaseline() {
  baseline = JSON.parse(freeze());
}

/**
 * Refresh only the live service status, so a draft is never overwritten.
 *
 * @returns {Promise<void>}
 */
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
    // A status refresh must never break a staged edit.
  }
}

/**
 * @returns {Promise<void>}
 */
export async function loadAdblock() {
  if (adblockLoaded.val && baseline) {
    await refreshAdblockStatus();
    return;
  }

  adblockError.val = '';

  try {
    if (demoMode) {
      adblockSettings.val = { ...DEFAULT_SETTINGS, enabled: false, forceDns: '1' };
      adblockLists.val = DEMO_LISTS.map((list, index) => ({
        ...list,
        enabled: false,
        size: Math.floor(list.size * (0.7 + Math.random() * 0.6)),
      }));
      adblockAllowed.val = ['example.com'];
      adblockBlocked.val = ['ads.example.org'];
      adblockStatus.val = {
        version: '1.2.4-r4',
        state: 'statusStopped',
        enabled: false,
        running: false,
        entries: 0,
        dns: 'dnsmasq.servers',
        forceDnsActive: false,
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
      captureAdblockBaseline();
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
    settingsKey = configEntry?.[0] ?? 'config';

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

    captureAdblockBaseline();
    adblockLoaded.val = true;
  } catch (error) {
    adblockError.val = error instanceof Error ? error.message : String(error);
  }
}

/**
 * @param {AdblockList} left
 * @param {AdblockList} right
 * @returns {boolean}
 */
function sameList(left, right) {
  return (
    left.name === right.name &&
    left.url === right.url &&
    left.action === right.action &&
    left.enabled === right.enabled
  );
}

/**
 * Stage every difference against the loaded snapshot.
 *
 * @returns {Promise<boolean>} true when there was something to stage.
 */
export async function saveAdblock() {
  if (!baseline) return false;

  const previous = /** @type {{settings: AdblockSettings, lists: AdblockList[], allowed: string[], blocked: string[]}} */ (
    JSON.parse(JSON.stringify(baseline))
  );

  const settings = adblockSettings.val;
  const settingsChanged =
    settings.enabled !== previous.settings.enabled ||
    settings.dns !== previous.settings.dns ||
    settings.forceDns !== previous.settings.forceDns ||
    settings.verbosity !== previous.settings.verbosity ||
    settings.led !== previous.settings.led;

  const previousByKey = new Map(previous.lists.map((list) => [list.key, list]));
  const currentByKey = new Map(adblockLists.val.map((list) => [list.key, list]));

  const added = adblockLists.val.filter((list) => !list.key);
  const removed = previous.lists.filter((list) => !currentByKey.has(list.key));
  const changed = adblockLists.val.filter((list) => {
    if (!list.key) return false;
    const old = previousByKey.get(list.key);
    return old ? !sameList(old, list) : false;
  });

  const allowedChanged =
    JSON.stringify(adblockAllowed.val) !== JSON.stringify(previous.allowed);
  const blockedChanged =
    JSON.stringify(adblockBlocked.val) !== JSON.stringify(previous.blocked);

  if (
    !settingsChanged &&
    !added.length &&
    !removed.length &&
    !changed.length &&
    !allowedChanged &&
    !blockedChanged
  ) {
    return false;
  }

  if (demoMode) {
    await new Promise((resolve) => setTimeout(resolve, 350));

    const lines = [];

    if (settingsChanged) {
      lines.push(
        `uci set adblock-fast.${settingsKey}.enabled='${settings.enabled ? '1' : '0'}'`,
        `uci set adblock-fast.${settingsKey}.force_dns='${settings.forceDns}'`,
      );
    }

    for (const list of changed) {
      lines.push(
        `uci set adblock-fast.${list.key}.enabled='${list.enabled ? '1' : '0'}'`,
      );
    }

    for (const list of added) {
      lines.push(
        `uci add adblock-fast list # =${list.name || list.url}`,
        `uci set adblock-fast.@list[-1].enabled='${list.enabled ? '1' : '0'}'`,
      );
    }

    for (const list of removed) {
      lines.push(`uci del adblock-fast.${list.key}`);
    }

    markDemoChange(ADBLOCK_CONFIG, lines);

    // Without a real UCI backend, keys are only local identity.
    adblockLists.val = adblockLists.val.map((list, index) => ({
      ...list,
      key: list.key || `local_${index}`,
    }));

    if (adblockStatus.val) {
      adblockStatus.val = {
        ...adblockStatus.val,
        enabled: settings.enabled,
        running: settings.enabled,
        dns: settings.dns,
        forceDnsActive: settings.forceDns === '1',
      };
    }

    captureAdblockBaseline();
    return true;
  }

  if (settingsChanged) {
    await call('uci', 'set', {
      config: ADBLOCK_CONFIG,
      section: settingsKey,
      values: {
        enabled: settings.enabled ? '1' : '0',
        dns: settings.dns,
        force_dns: settings.forceDns,
        verbosity: settings.verbosity,
        ...(settings.led ? { led: settings.led } : {}),
      },
    });
  }

  if (allowedChanged || blockedChanged) {
    await call('uci', 'set', {
      config: ADBLOCK_CONFIG,
      section: settingsKey,
      values: {
        allowed_domain: adblockAllowed.val,
        blocked_domain: adblockBlocked.val,
      },
    });
  }

  for (const list of removed) {
    await call('uci', 'delete', {
      config: ADBLOCK_CONFIG,
      section: list.key,
    });
  }

  for (const list of changed) {
    await call('uci', 'set', {
      config: ADBLOCK_CONFIG,
      section: list.key,
      values: {
        enabled: list.enabled ? '1' : '0',
        action: list.action,
        name: list.name,
        url: list.url,
      },
    });
  }

  for (const list of added) {
    const created = await call('uci', 'add', {
      config: ADBLOCK_CONFIG,
      type: 'file_url',
      values: {
        enabled: list.enabled ? '1' : '0',
        action: list.action,
        name: list.name,
        url: list.url,
      },
    });

    const key = created?.section;
    if (key) {
      adblockLists.val = adblockLists.val.map((item) =>
        item === list ? { ...item, key } : item,
      );
    }
  }

  await refreshChanges();
  captureAdblockBaseline();
  return true;
}

/**
 * @param {'start' | 'stop' | 'restart' | 'reload' | 'dl' | 'pause' | 'enable' | 'disable'} action
 * @returns {Promise<void>}
 */
export async function runAdblockAction(action) {
  if (demoMode) {
    await new Promise((resolve) => setTimeout(resolve, 450));

    if (adblockStatus.val) {
      const status = adblockStatus.val;

      if (action === 'stop' || action === 'pause') {
        adblockStatus.val = { ...status, running: false, state: 'statusStopped' };
      } else if (
        action === 'start' ||
        action === 'reload' ||
        action === 'restart' ||
        action === 'dl'
      ) {
        adblockStatus.val = {
          ...status,
          running: true,
          state: 'statusSuccess',
          entries:
            action === 'dl'
              ? 100000 + Math.floor(Math.random() * 400000)
              : status.entries,
        };
      } else if (action === 'enable' || action === 'disable') {
        adblockStatus.val = { ...status, enabled: action === 'enable' };
        adblockSettings.val = {
          ...adblockSettings.val,
          enabled: action === 'enable',
        };
        markDemoChange(ADBLOCK_CONFIG);
      }
    }

    return;
  }

  if (action === 'enable' || action === 'disable') {
    await call('luci.adblock-fast', 'setInitAction', {
      name: ADBLOCK_SERVICE,
      action,
    });
    await call('uci', 'set', {
      config: ADBLOCK_CONFIG,
      section: settingsKey,
      values: { enabled: action === 'enable' ? '1' : '0' },
    });
    adblockSettings.val = {
      ...adblockSettings.val,
      enabled: action === 'enable',
    };
    adblockPlatform.val = { ...adblockPlatform.val };
    captureAdblockBaseline();
    await refreshChanges();
    return;
  }

  await call('luci.adblock-fast', 'setInitAction', {
    name: ADBLOCK_SERVICE,
    action,
  });

  await new Promise((resolve) => setTimeout(resolve, 1200));
  await refreshAdblockStatus();
}

/** @returns {boolean} */
export function adblockHasChanges() {
  return baseline ? freeze() !== JSON.stringify(baseline) : false;
}
