// @ts-check

import van from '../vendor/van.js';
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
 * @property {boolean} enabled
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

/** @returns {Promise<void>} */
export async function refreshDohStatus() {
  if (demoMode) return;

  try {
    const reply = await call('luci.https-dns-proxy', 'getInitStatus', {
      name: DOH_CONFIG,
    });
    dohStatus.val = reply?.[DOH_CONFIG] ?? null;
  } catch {
    // Status is optional; the configured instances are still useful.
  }
}

/**
 * Human name for a resolver, based on the provider catalogue exposed by LuCI.
 *
 * @param {string} resolver
 * @returns {string}
 */
export function dohProviderName(resolver) {
  for (const provider of dohProviders.val) {
    const template = String(provider.template ?? '');
    const parts = template.split('{option}');

    if (parts.length === 1) {
      if (resolver === template) return String(provider.title ?? template);
      continue;
    }

    const expression = new RegExp(
      `^${parts[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(.*)${parts[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`,
    );
    const match = resolver.match(expression);
    if (match) return String(provider.title ?? template);
  }

  return '';
}

/** @returns {Promise<void>} */
export async function loadDoh() {
  if (dohLoaded.val) {
    await refreshDohStatus();
    return;
  }

  dohError.val = '';

  try {
    if (demoMode) {
      const suffix = Math.random().toString(16).slice(2, 8);
      const providers = [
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
      const resolvers = [
        {
          resolver: 'https://dns.example.net/dns-query',
          bootstrap: `192.0.2.${10 + Math.floor(Math.random() * 40)},2001:db8::${10 + Math.floor(Math.random() * 40)}`,
        },
        {
          resolver: 'https://doh.example.org/dns-query',
          bootstrap: `198.51.100.${10 + Math.floor(Math.random() * 40)},2001:db8::${60 + Math.floor(Math.random() * 40)}`,
        },
      ];
      const count = 1 + Math.floor(Math.random() * 2);

      dohProviders.val = providers;
      dohSettings.val = {
        forceDns: Math.random() > 0.25,
        canaryIcloud: Math.random() > 0.5,
        canaryMozilla: Math.random() > 0.5,
      };
      dohInstances.val = resolvers.slice(0, count).map((entry, index) => ({
        key: `demo_${suffix}_${index}`,
        resolver: entry.resolver,
        bootstrap: entry.bootstrap,
        listenAddr: '127.0.0.1',
        listenPort: String(5053 + index),
        enabled: Math.random() > 0.2,
      }));
      dohStatus.val = {
        enabled: true,
        running: Math.random() > 0.15,
        version: `2.1.${Math.floor(Math.random() * 5)}`,
        force_dns_active: Math.random() > 0.3,
        force_dns_ports: [53, 853],
      };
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
          enabled: !truthy(instance.disabled),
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

    dohLoaded.val = true;
    await refreshDohStatus();
  } catch (error) {
    dohError.val = error instanceof Error ? error.message : String(error);
  }
}
