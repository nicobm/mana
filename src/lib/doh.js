// @ts-check

import van from '../vendor/van.js';
import { markDemoChange, refreshChanges } from './changes.js';
import { demoMode } from './demo.js';
import { call } from './rpc.js';

export const DOH_CONFIG = 'https-dns-proxy';

/**
 * @typedef {object} DohInstance
 * @property {string} key
 * @property {string} resolver
 * @property {string} bootstrap
 * @property {string} listenAddr
 * @property {string} listenPort
 *
 * @typedef {object} DohSettings
 * @property {boolean} forceDns
 * @property {boolean} canaryIcloud
 * @property {boolean} canaryMozilla
 */

export const dohLoaded = van.state(false);
/** @type {import('../vendor/van.js').State<string>} */
export const dohError = van.state('');
/** @type {import('../vendor/van.js').State<DohSettings>} */
export const dohSettings = van.state({
  forceDns: false,
  canaryIcloud: false,
  canaryMozilla: false,
});
/** @type {import('../vendor/van.js').State<DohInstance[]>} */
export const dohInstances = van.state([]);
/** @type {import('../vendor/van.js').State<Record<string, any> | null>} */
export const dohStatus = van.state(null);
/** @type {import('../vendor/van.js').State<any[]>} */
export const dohProviders = van.state([]);

/** @type {{settings: DohSettings, instances: DohInstance[]} | null} */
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

/** @returns {void} */
export function captureDohBaseline() {
  baseline = {
    settings: { ...dohSettings.val },
    instances: dohInstances.val.map((instance) => ({ ...instance })),
  };
}

/** @returns {Promise<void>} */
export async function refreshDohStatus() {
  if (demoMode) return;

  try {
    const reply = await call('luci.https-dns-proxy', 'getInitStatus', {
      name: DOH_CONFIG,
    });
    dohStatus.val = reply?.[DOH_CONFIG] ?? null;
  } catch {
    // Keep the editable instances usable if status is unavailable.
  }
}

/**
 * @param {'start' | 'restart' | 'stop' | 'enable' | 'disable'} action
 * @returns {Promise<void>}
 */
export async function runDohAction(action) {
  if (demoMode) {
    await new Promise((resolve) => setTimeout(resolve, 450));
    const current = dohStatus.val ?? {
      enabled: true,
      running: true,
      version: '2.1.0',
      force_dns_active: true,
      force_dns_ports: [53, 853],
    };

    if (action === 'stop') {
      dohStatus.val = { ...current, running: false };
    } else if (action === 'start' || action === 'restart') {
      dohStatus.val = { ...current, running: true };
    } else {
      dohStatus.val = { ...current, enabled: action === 'enable' };
    }

    return;
  }

  await call('luci.https-dns-proxy', 'setInitAction', {
    name: DOH_CONFIG,
    action,
  });
  await new Promise((resolve) => setTimeout(resolve, 900));
  await refreshDohStatus();
}

/** @returns {Promise<void>} */
export async function loadDoh() {
  if (dohLoaded.val) return;

  dohError.val = '';

  try {
    if (demoMode) {
      dohSettings.val = {
        forceDns: true,
        canaryIcloud: true,
        canaryMozilla: true,
      };
      dohProviders.val = [
        {
          title: 'Example DNS',
          template: 'https://dns.example.net/dns-query',
          bootstrap_dns: '192.0.2.1',
        },
        {
          title: 'Example Filtered',
          template: 'https://{option}.example.net/dns-query',
          bootstrap_dns: '192.0.2.2',
          params: {
            option: {
              description: 'Variant',
              type: 'select',
              options: [
                { value: 'family', description: 'Family' },
                { value: 'unfiltered', description: 'Unfiltered' },
              ],
              default: 'family',
            },
          },
        },
      ];
      dohStatus.val = {
        enabled: true,
        running: true,
        version: '2.1.0',
        force_dns_active: true,
        force_dns_ports: [53, 853],
      };
      dohInstances.val = [
        {
          key: 'cfg0',
          resolver: 'https://cloudflare-dns.com/dns-query',
          bootstrap:
            '1.1.1.1,1.0.0.1,2606:4700:4700::1111,2606:4700:4700::1001',
          listenAddr: '127.0.0.1',
          listenPort: '5053',
        },
        {
          key: 'cfg1',
          resolver: 'https://dns.google/dns-query',
          bootstrap:
            '8.8.8.8,8.8.4.4,2001:4860:4860::8888,2001:4860:4860::8844',
          listenAddr: '127.0.0.1',
          listenPort: '5054',
        },
      ];
      captureDohBaseline();
      dohLoaded.val = true;
      return;
    }

    const reply = await call('uci', 'get', { config: DOH_CONFIG });
    const values = reply?.values ?? {};
    const config = values.config ?? values['@config[0]'] ?? {};

    dohSettings.val = {
      forceDns: truthy(config.force_dns),
      canaryIcloud: truthy(config.canary_domains_icloud),
      canaryMozilla: truthy(config.canary_domains_mozilla),
    };

    dohInstances.val = Object.entries(values)
      .filter(
        ([, value]) =>
          value && typeof value === 'object' && 'resolver_url' in value,
      )
      .map(([key, value]) => {
        const instance = /** @type {Record<string, any>} */ (value);
        return {
          key,
          resolver: text(instance.resolver_url),
          bootstrap: text(instance.bootstrap_dns),
          listenAddr: text(instance.listen_addr),
          listenPort: text(instance.listen_port),
        };
      });

    try {
      const providersReply = await call('luci.https-dns-proxy', 'getProviders', {
        name: DOH_CONFIG,
      });
      dohProviders.val = Array.isArray(providersReply?.[DOH_CONFIG])
        ? providersReply[DOH_CONFIG]
        : [];
    } catch {
      dohProviders.val = [];
    }

    captureDohBaseline();
    dohLoaded.val = true;
    await refreshDohStatus();
  } catch (error) {
    dohError.val = error instanceof Error ? error.message : String(error);
  }
}

/**
 * @param {DohInstance} left
 * @param {DohInstance} right
 * @returns {boolean}
 */
function sameInstance(left, right) {
  return (
    left.resolver === right.resolver &&
    left.bootstrap === right.bootstrap &&
    left.listenAddr === right.listenAddr &&
    left.listenPort === right.listenPort
  );
}

/**
 * @param {DohInstance} instance
 * @returns {Record<string, string>}
 */
function instanceValues(instance) {
  return {
    resolver_url: instance.resolver.trim(),
    ...(instance.bootstrap.trim() ? { bootstrap_dns: instance.bootstrap.trim() } : {}),
    ...(instance.listenAddr.trim() ? { listen_addr: instance.listenAddr.trim() } : {}),
    ...(instance.listenPort.trim() ? { listen_port: instance.listenPort.trim() } : {}),
  };
}

/**
 * @returns {Promise<boolean>}
 */
export async function saveDoh() {
  if (!baseline) return false;

  const settingsChanged =
    dohSettings.val.forceDns !== baseline.settings.forceDns ||
    dohSettings.val.canaryIcloud !== baseline.settings.canaryIcloud ||
    dohSettings.val.canaryMozilla !== baseline.settings.canaryMozilla;

  const previousByKey = new Map(
    baseline.instances.map((instance) => [instance.key, instance]),
  );
  const currentByKey = new Map(
    dohInstances.val.map((instance) => [instance.key, instance]),
  );
  const added = dohInstances.val.filter((instance) => !instance.key);
  const removed = baseline.instances.filter(
    (instance) => !currentByKey.has(instance.key),
  );
  const changed = dohInstances.val.filter((instance) => {
    if (!instance.key) return false;
    const old = previousByKey.get(instance.key);
    return old ? !sameInstance(old, instance) : false;
  });

  if (!settingsChanged && !added.length && !removed.length && !changed.length) {
    return false;
  }

  if (demoMode) {
    await new Promise((resolve) => setTimeout(resolve, 350));

    const lines = [];
    /** @param {string} prefix @param {any} instance */
    const instanceLines = (prefix, instance) => [
      `uci set ${prefix}.resolver_url='${instance.resolver}'`,
      `uci set ${prefix}.bootstrap_dns='${instance.bootstrap}'`,
      `uci set ${prefix}.listen_addr='${instance.listenAddr}'`,
      `uci set ${prefix}.listen_port='${instance.listenPort}'`,
    ];

    if (settingsChanged) {
      lines.push(
        `uci set https-dns-proxy.config.force_dns='${dohSettings.val.forceDns ? '1' : '0'}'`,
        `uci set https-dns-proxy.config.canary_domains_icloud='${dohSettings.val.canaryIcloud ? '1' : '0'}'`,
        `uci set https-dns-proxy.config.canary_domains_mozilla='${dohSettings.val.canaryMozilla ? '1' : '0'}'`,
      );
    }

    for (const instance of removed) {
      lines.push(`uci del https-dns-proxy.${instance.key}`);
    }

    for (const instance of changed) {
      lines.push(...instanceLines(`https-dns-proxy.${instance.key}`, instance));
    }

    for (const instance of added) {
      lines.push(
        `uci add https-dns-proxy https-dns-proxy # =${instance.resolver}`,
        ...instanceLines('https-dns-proxy.@https-dns-proxy[-1]', instance),
      );
    }

    markDemoChange(DOH_CONFIG, lines);
    dohInstances.val = dohInstances.val.map((instance, index) => ({
      ...instance,
      key: instance.key || `local_${index}`,
    }));
    captureDohBaseline();
    return true;
  }

  if (settingsChanged) {
    await call('uci', 'set', {
      config: DOH_CONFIG,
      section: 'config',
      values: {
        force_dns: dohSettings.val.forceDns ? '1' : '0',
        canary_domains_icloud: dohSettings.val.canaryIcloud ? '1' : '0',
        canary_domains_mozilla: dohSettings.val.canaryMozilla ? '1' : '0',
      },
    });
  }

  for (const instance of removed) {
    await call('uci', 'delete', { config: DOH_CONFIG, section: instance.key });
  }

  for (const instance of changed) {
    await call('uci', 'set', {
      config: DOH_CONFIG,
      section: instance.key,
      values: instanceValues(instance),
    });
  }

  for (const instance of added) {
    const created = await call('uci', 'add', {
      config: DOH_CONFIG,
      type: 'https-dns-proxy',
      values: instanceValues(instance),
    });
    const key = created?.section;
    if (key) {
      dohInstances.val = dohInstances.val.map((item) =>
        item === instance ? { ...item, key } : item,
      );
    }
  }

  await refreshChanges();
  captureDohBaseline();
  return true;
}

/** @returns {boolean} */
export function dohHasChanges() {
  if (!baseline) return false;

  return (
    JSON.stringify(dohSettings.val) !== JSON.stringify(baseline.settings) ||
    JSON.stringify(dohInstances.val) !== JSON.stringify(baseline.instances)
  );
}
