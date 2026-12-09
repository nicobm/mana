// @ts-check

import van from '../vendor/van.js';
import { demoMode } from './demo.js';
import { call } from './rpc.js';

export const DDNS_CONFIG = 'ddns';

/**
 * @typedef {object} DdnsService
 * @property {string} key
 * @property {string} serviceName
 * @property {string} lookupHost
 * @property {string} domain
 * @property {string} username
 * @property {boolean} enabled
 * @property {boolean} useHttps
 * @property {boolean} useIpv6
 * @property {string} ipSource
 * @property {string} ipNetwork
 * @property {string} iface
 * @property {string} checkInterval
 * @property {string} checkUnit
 * @property {string} forceInterval
 * @property {string} forceUnit
 *
 * @typedef {object} DdnsStatus
 * @property {number} pid
 * @property {string} ip
 * @property {string} lastUpdate
 * @property {string} nextCheck
 * @property {string} nextUpdate
 */

export const ddnsLoaded = van.state(false);
/** @type {import('../vendor/van.js').State<string>} */
export const ddnsError = van.state('');
/** @type {import('../vendor/van.js').State<DdnsService[]>} */
export const ddnsServices = van.state([]);
/** @type {import('../vendor/van.js').State<Record<string, DdnsStatus>>} */
export const ddnsStatus = van.state({});
/** @type {import('../vendor/van.js').State<Record<string, any>>} */
export const ddnsState = van.state({});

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
 * @param {Record<string, any>} value
 * @returns {DdnsService}
 */
function parseService(value) {
  return {
    key: '',
    serviceName: text(value.service_name) || 'duckdns.org',
    lookupHost: text(value.lookup_host),
    domain: text(value.domain),
    username: text(value.username),
    enabled: value.enabled == null ? true : truthy(value.enabled),
    useHttps: truthy(value.use_https),
    useIpv6: truthy(value.use_ipv6),
    ipSource: text(value.ip_source) || 'network',
    ipNetwork: text(value.ip_network) || 'wan',
    iface: text(value.interface) || 'wan',
    checkInterval: text(value.check_interval) || '10',
    checkUnit: text(value.check_unit) || 'minutes',
    forceInterval: text(value.force_interval) || '72',
    forceUnit: text(value.force_unit) || 'hours',
  };
}

/**
 * @param {any} reply
 * @returns {Record<string, DdnsStatus>}
 */
function parseStatuses(reply) {
  /** @type {Record<string, DdnsStatus>} */
  const statuses = {};

  if (reply && typeof reply === 'object') {
    for (const [key, value] of Object.entries(reply)) {
      if (!value || typeof value !== 'object') continue;
      const status = /** @type {Record<string, any>} */ (value);
      statuses[key] = {
        pid: Number(status.pid) || 0,
        ip: text(status.ip),
        lastUpdate: text(status.last_update),
        nextCheck: text(status.next_check),
        nextUpdate: text(status.next_update),
      };
    }
  }

  return statuses;
}

/** @returns {Promise<void>} */
export async function refreshDdnsStatus() {
  if (demoMode) return;

  try {
    const [statusReply, stateReply] = await Promise.all([
      call('luci.ddns', 'get_services_status').catch(() => null),
      call('luci.ddns', 'get_ddns_state').catch(() => null),
    ]);

    ddnsStatus.val = parseStatuses(statusReply);
    if (stateReply) ddnsState.val = stateReply;
  } catch {
    // Status is optional; the UCI services are still useful.
  }
}

/**
 * @param {number} offsetMinutes
 * @returns {string}
 */
function stamp(offsetMinutes) {
  return new Date(Date.now() + offsetMinutes * 60_000)
    .toISOString()
    .slice(0, 16)
    .replace('T', ' ');
}

/** @returns {void} */
function loadDemo() {
  const providers = ['duckdns.org', 'no-ip.com', 'dynv6.com', 'cloudflare.com'];
  const words = ['home', 'office', 'lab', 'cabin', 'studio', 'attic'];
  const suffix = Math.random().toString(16).slice(2, 6);
  const count = 1 + Math.floor(Math.random() * 2);
  const services = Array.from({ length: count }, (_, index) => {
    const provider = providers[Math.floor(Math.random() * providers.length)];
    const name = `${words[Math.floor(Math.random() * words.length)]}-${suffix}${index}`;
    return {
      key: `demo_${suffix}_${index}`,
      serviceName: provider,
      lookupHost: `${name}.example.net`,
      domain: name,
      username: name,
      enabled: Math.random() > 0.2,
      useHttps: true,
      useIpv6: Math.random() > 0.6,
      ipSource: 'network',
      ipNetwork: 'wan',
      iface: 'wan',
      checkInterval: String(5 + Math.floor(Math.random() * 20)),
      checkUnit: 'minutes',
      forceInterval: String(24 + Math.floor(Math.random() * 96)),
      forceUnit: 'hours',
    };
  });
  /** @type {Record<string, DdnsStatus>} */
  const status = {};

  for (const service of services) {
    const running = service.enabled && Math.random() > 0.2;
    status[service.key] = {
      pid: running ? 2000 + Math.floor(Math.random() * 3000) : 0,
      ip: `203.0.113.${2 + Math.floor(Math.random() * 250)}`,
      lastUpdate: stamp(-Math.floor(Math.random() * 1440) - 5),
      nextCheck: stamp(1 + Math.floor(Math.random() * 20)),
      nextUpdate: running
        ? stamp(30 + Math.floor(Math.random() * 2000))
        : '',
    };
  }

  ddnsServices.val = services;
  ddnsStatus.val = status;
  ddnsState.val = {
    _version: `2.${Math.floor(Math.random() * 8)}.${Math.floor(Math.random() * 9)}`,
    _enabled: services.some((service) => service.enabled),
    _services_list: stamp(-Math.floor(Math.random() * 1440) - 60),
  };
}

/** @returns {Promise<void>} */
export async function loadDdns() {
  if (ddnsLoaded.val) {
    await refreshDdnsStatus();
    return;
  }

  ddnsError.val = '';

  try {
    if (demoMode) {
      loadDemo();
      ddnsLoaded.val = true;
      return;
    }

    const configReply = await call('uci', 'get', { config: DDNS_CONFIG });
    const values = configReply?.values ?? {};

    ddnsServices.val = Object.entries(values)
      .filter(
        ([key, value]) =>
          key !== 'global' &&
          !key.startsWith('@global[') &&
          value &&
          typeof value === 'object' &&
          ('service_name' in value ||
            'lookup_host' in value ||
            'update_url' in value ||
            key.startsWith('@service[')),
      )
      .map(([key, value]) => ({
        ...parseService(/** @type {Record<string, any>} */ (value)),
        key,
      }));

    await refreshDdnsStatus();
    ddnsLoaded.val = true;
  } catch (error) {
    ddnsError.val = error instanceof Error ? error.message : String(error);
  }
}
