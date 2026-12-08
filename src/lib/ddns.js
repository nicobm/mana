// @ts-check

import van from '../vendor/van.js';
import { markDemoChange, refreshChanges } from './changes.js';
import { demoMode } from './demo.js';
import { call } from './rpc.js';

export const DDNS_CONFIG = 'ddns';
export const DDNS_SERVICE = 'ddns';

/**
 * @typedef {object} DdnsService
 * @property {string} key UCI section name; empty for a local addition.
 * @property {string} name Section name for a new service.
 * @property {string} serviceName
 * @property {string} lookupHost
 * @property {string} domain
 * @property {string} username
 * @property {string} password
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
/** @type {import('../vendor/van.js').State<string[]>} */
export const ddnsProviders = van.state([]);

/**
 * LuCI builds the provider list from the installed ddns-scripts providers
 * plus the downloadable catalog in /usr/share/ddns/list.
 *
 * @returns {Promise<void>}
 */
async function loadDdnsProviders() {
  try {
    const [defaults, custom, catalog] = await Promise.all([
      call('file', 'list', { path: '/usr/share/ddns/default' }).catch(() => null),
      call('file', 'list', { path: '/usr/share/ddns/custom' }).catch(() => null),
      call('file', 'read', { path: '/usr/share/ddns/list' }).catch(() => null),
    ]);

    const names = new Set();

    for (const reply of [defaults, custom]) {
      const entries = Array.isArray(reply?.entries) ? reply.entries : [];

      for (const entry of entries) {
        const name = String(entry?.name ?? '').replace(/\.json$/, '');
        if (name) names.add(name);
      }
    }

    const text = typeof catalog?.data === 'string' ? catalog.data : '';

    for (const line of text.split('\n')) {
      const name = line.trim();
      if (name) names.add(name);
    }

    ddnsProviders.val = [...names].sort((left, right) => left.localeCompare(right));
  } catch {
    ddnsProviders.val = [];
  }
}

/** @type {DdnsService[] | null} */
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

/** @returns {DdnsService[]} */
function copyServices() {
  return ddnsServices.val.map((service) => ({ ...service }));
}

/** @returns {void} */
export function captureDdnsBaseline() {
  baseline = copyServices();
}

/**
 * @param {Record<string, any>} value
 * @returns {DdnsService}
 */
function parseService(value) {
  return {
    key: '',
    name: '',
    serviceName: text(value.service_name) || 'duckdns.org',
    lookupHost: text(value.lookup_host),
    domain: text(value.domain),
    username: text(value.username),
    password: text(value.password),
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
 * Refresh only the live state, never the editable service model.
 *
 * @returns {Promise<void>}
 */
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
    // A status refresh must never clobber an edit.
  }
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
export async function loadDdns() {
  if (ddnsLoaded.val) {
    await refreshDdnsStatus();
    return;
  }

  ddnsError.val = '';

  try {
    await loadDdnsProviders();

    if (demoMode) {
      /** @param {number} offsetMinutes @returns {string} */
      const stamp = (offsetMinutes) =>
        new Date(Date.now() + offsetMinutes * 60_000)
          .toISOString()
          .slice(0, 16)
          .replace('T', ' ');
      ddnsServices.val = [];
      ddnsStatus.val = {};
      ddnsState.val = {
        _version: '2.8.7-1',
        _enabled: false,
        _services_list: stamp(-Math.floor(Math.random() * 1440) - 60),
      };
      captureDdnsBaseline();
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
    captureDdnsBaseline();
    ddnsLoaded.val = true;
  } catch (error) {
    ddnsError.val = error instanceof Error ? error.message : String(error);
  }
}

/**
 * @param {DdnsService} left
 * @param {DdnsService} right
 * @returns {boolean}
 */
function sameService(left, right) {
  return (
    left.serviceName === right.serviceName &&
    left.lookupHost === right.lookupHost &&
    left.domain === right.domain &&
    left.username === right.username &&
    left.password === right.password &&
    left.enabled === right.enabled &&
    left.useHttps === right.useHttps &&
    left.useIpv6 === right.useIpv6 &&
    left.ipSource === right.ipSource &&
    left.ipNetwork === right.ipNetwork &&
    left.iface === right.iface &&
    left.checkInterval === right.checkInterval &&
    left.checkUnit === right.checkUnit &&
    left.forceInterval === right.forceInterval &&
    left.forceUnit === right.forceUnit
  );
}

/**
 * @param {DdnsService} service
 * @returns {Record<string, string>}
 */
function serviceValues(service) {
  return {
    enabled: service.enabled ? '1' : '0',
    service_name: service.serviceName,
    lookup_host: service.lookupHost.trim(),
    domain: service.domain.trim(),
    username: service.username.trim(),
    password: service.password,
    use_https: service.useHttps ? '1' : '0',
    use_ipv6: service.useIpv6 ? '1' : '0',
    ip_source: service.ipSource,
    ip_network: service.ipNetwork,
    interface: service.iface,
    check_interval: service.checkInterval,
    check_unit: service.checkUnit,
    force_interval: service.forceInterval,
    force_unit: service.forceUnit,
  };
}

/**
 * @returns {Promise<boolean>}
 */
export async function saveDdns() {
  if (!baseline) return false;

  const previousByKey = new Map(baseline.map((service) => [service.key, service]));
  const currentByKey = new Map(ddnsServices.val.map((service) => [service.key, service]));
  const added = ddnsServices.val.filter((service) => !service.key);
  const removed = baseline.filter((service) => !currentByKey.has(service.key));
  const changed = ddnsServices.val.filter((service) => {
    if (!service.key) return false;
    const old = previousByKey.get(service.key);
    return old ? !sameService(old, service) : false;
  });

  if (!added.length && !removed.length && !changed.length) return false;

  if (demoMode) {
    await new Promise((resolve) => setTimeout(resolve, 350));

    const lines = [];
    /** @param {string} prefix @param {any} service */
    const serviceLines = (prefix, service) => [
      `uci set ${prefix}.service_name='${service.serviceName}'`,
      `uci set ${prefix}.lookup_host='${service.lookupHost}'`,
      `uci set ${prefix}.domain='${service.domain}'`,
      `uci set ${prefix}.username='${service.username}'`,
      `uci set ${prefix}.password='${service.password}'`,
      `uci set ${prefix}.use_https='${service.useHttps ? '1' : '0'}'`,
      `uci set ${prefix}.enabled='${service.enabled ? '1' : '0'}'`,
    ];

    for (const service of removed) lines.push(`uci del ddns.${service.key}`);

    for (const service of changed) {
      lines.push(...serviceLines(`ddns.${service.key}`, service));
    }

    for (const service of added) {
      lines.push(
        `uci add ddns service # =${service.name}`,
        ...serviceLines('ddns.@service[-1]', service),
      );
    }

    markDemoChange(DDNS_CONFIG, lines);
    ddnsServices.val = ddnsServices.val.map((service, index) => ({
      ...service,
      key: service.key || service.name || `local_${index}`,
    }));
    captureDdnsBaseline();
    return true;
  }

  for (const service of removed) {
    await call('uci', 'delete', { config: DDNS_CONFIG, section: service.key });
    const next = { ...ddnsStatus.val };
    delete next[service.key];
    ddnsStatus.val = next;
  }

  for (const service of changed) {
    await call('uci', 'set', {
      config: DDNS_CONFIG,
      section: service.key,
      values: serviceValues(service),
    });
  }

  for (const service of added) {
    const created = await call('uci', 'add', {
      config: DDNS_CONFIG,
      type: 'service',
      name: service.name || undefined,
      values: {
        ...serviceValues(service),
        retry_max_count: '0',
        retry_interval: '60',
        retry_unit: 'seconds',
        use_logfile: '1',
        use_syslog: '2',
      },
    });
    const key = created?.section;
    if (key) {
      ddnsServices.val = ddnsServices.val.map((item) =>
        item === service ? { ...item, key } : item,
      );
    }
  }

  await refreshChanges();
  captureDdnsBaseline();
  return true;
}

/**
 * @param {'start' | 'stop' | 'restart' | 'reload'} action
 * @param {string} [section]
 * @returns {Promise<void>}
 */
export async function runDdnsAction(action, section) {
  if (demoMode) {
    await new Promise((resolve) => setTimeout(resolve, 450));

    if (section) {
      const status = ddnsStatus.val[section];

      if (action === 'stop') {
        ddnsStatus.val = {
          ...ddnsStatus.val,
          [section]: {
            ...(status ?? { ip: '', lastUpdate: '', nextCheck: '', nextUpdate: '' }),
            pid: 0,
            nextUpdate: 'Stopped',
          },
        };
      } else {
        ddnsStatus.val = {
          ...ddnsStatus.val,
          [section]: {
            ...(status ?? { ip: '', lastUpdate: '', nextCheck: '', nextUpdate: '' }),
            pid: 2456,
            nextUpdate: '2026-12-11 08:39',
          },
        };
      }

      return;
    }

    if (action === 'stop') {
      ddnsState.val = { ...ddnsState.val, _enabled: false };
    } else if (action === 'start' || action === 'restart') {
      ddnsState.val = { ...ddnsState.val, _enabled: true };
    }

    return;
  }

  if (section) {
    await call('file', 'exec', {
      command: '/etc/init.d/ddns',
      params: [action, section],
    });
  } else {
    await call('rc', 'init', { name: DDNS_SERVICE, action });
  }

  await new Promise((resolve) => setTimeout(resolve, 900));
  await refreshDdnsStatus();
}

/**
 * LuCI's Start/Stop button changes init autostart and the running state.
 *
 * @param {boolean} enabled
 * @returns {Promise<void>}
 */
export async function setDdnsEnabled(enabled) {
  if (demoMode) {
    ddnsState.val = { ...ddnsState.val, _enabled: enabled };
    return;
  }

  await call('rc', 'init', { name: DDNS_SERVICE, action: enabled ? 'enable' : 'disable' });
  await call('rc', 'init', { name: DDNS_SERVICE, action: enabled ? 'start' : 'stop' });
  await new Promise((resolve) => setTimeout(resolve, 700));
  await refreshDdnsStatus();
}

/** @returns {Promise<void>} */
export async function updateDdnsServicesList() {
  if (demoMode) {
    ddnsState.val = {
      ...ddnsState.val,
      _services_list: new Date().toISOString().slice(0, 16).replace('T', ' '),
    };
    return;
  }

  await call('file', 'exec', { command: '/usr/bin/ddns', params: ['service', 'update'] });
  await refreshDdnsStatus();
}

/** @returns {boolean} */
export function ddnsHasChanges() {
  if (!baseline) return false;
  return JSON.stringify(ddnsServices.val) !== JSON.stringify(baseline);
}
