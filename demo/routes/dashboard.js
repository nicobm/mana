import van from '../vendor/van.js';
import { lineChart } from '../components/chart.js';
import { topology } from '../components/topology.js';
import { icon } from '../components/icons.js';
import { adblockLists, adblockStatus, loadAdblock } from '../lib/adblock.js';
import { aliases, loadAliases, saveAlias as persistAlias } from '../lib/aliases.js';
import { chronySources, loadChrony } from '../lib/chrony.js';
import { clientsFromLeases, mergeClients, peersFromWireGuard } from '../lib/clients.js';
import { ddnsServices, ddnsStatus, loadDdns } from '../lib/ddns.js';
import { registerDiagnostics } from '../lib/diagnostics.js';
import { dohInstances, dohStatus, loadDoh } from '../lib/doh.js';
import {
  formatBytes,
  formatLastSeen,
  formatLeaseRemaining,
  formatRate,
  formatUptime,
  percent,
} from '../lib/format.js';
import { lang, t } from '../lib/i18n.js';
import { refreshMs } from '../lib/refresh.js';
import { batch, call } from '../lib/rpc.js';
import { route } from '../lib/router.js';
import { board } from '../lib/system.js';
import {
  loadWireguard,
  peerOnline,
  wgInterface,
  wgPeers,
} from '../lib/wireguard.js';

const {
  div,
  section,
  span,
  p,
  b,
  small,
  h2,
  i,
  button,
  dl,
  dt,
  dd,
  table,
  thead,
  tbody,
  tr,
  th,
  td,
  input,
} = van.tags;

const info = van.state(/** @type {any} */ (null));
const systemConfig = van.state(/** @type {any} */ (null));
const unixtime = van.state(0);
const interfaces = van.state(/** @type {any[]} */ ([]));
const wired = van.state(/** @type {import('../lib/clients.js').Client[]} */ ([]));
const vpn = van.state(/** @type {import('../lib/clients.js').Client[]} */ ([]));
const loading = van.state(false);
const error = van.state('');
const now = van.state(Date.now());
const temperature = van.state(
  /** @type {{ celsius: number, label: string } | null} */ (null),
);
const dnsCurrent = van.state(/** @type {string[]} */ ([]));
const offloading = van.state(/** @type {'' | 'none' | 'software' | 'hardware'} */ (''));
const editingAlias = van.state('');
const aliasDraft = van.state('');
const aliasError = van.state('');
const aliasBusy = van.state(false);
const history = van.state({
  /** @type {number[]} */ load1: [],
  /** @type {number[]} */ load5: [],
  /** @type {number[]} */ load15: [],
  /** @type {number[]} */ memory: [],
  /** @type {number[]} */ rx: [],
  /** @type {number[]} */ tx: [],
});

const HISTORY_POINTS = 30;

let fetchedAt = Date.now();
let tick = 0;
let started = false;
let lastWan = { rx: 0, tx: 0, at: 0, rateRx: 0, rateTx: 0 };

/**
 * @param {any} iface
 * @returns {string}
 */
function primaryAddress(iface) {
  if (!iface) return '—';

  const v4 = iface['ipv4-address']?.[0];
  if (v4?.address) return v4.mask != null ? `${v4.address}/${v4.mask}` : v4.address;

  const v6 = iface['ipv6-address']?.[0];
  if (v6?.address) return v6.mask != null ? `${v6.address}/${v6.mask}` : v6.address;

  return '—';
}

/**
 * @param {unknown} value
 * @returns {string[]}
 */
function listValues(value) {
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  return value == null || value === '' ? [] : [String(value)];
}

/**
 * @param {string} value
 * @returns {boolean}
 */
function isUpstream(value) {
  return !value.startsWith('/') && (value.includes('#') || /^[0-9a-f:.]+$/i.test(value));
}

/**
 * @param {Record<string, any>} values
 * @returns {string[]}
 */
function dnsmasqUpstreams(values) {
  const servers = new Set();

  for (const [key, value] of Object.entries(values)) {
    if (key !== 'dnsmasq' && !key.startsWith('@dnsmasq')) continue;

    for (const option of ['server', 'doh_server']) {
      for (const item of listValues(value?.[option])) {
        if (isUpstream(item)) servers.add(item);
      }
    }
  }

  return [...servers];
}

/**
 * @param {number} value
 * @returns {string}
 */
function formatCount(value) {
  return new Intl.NumberFormat(lang.val === 'es' ? 'es-AR' : 'en-US').format(value);
}

/**
 * Resolver host of the first DoH instance, without the URL path.
 * @returns {string}
 */
function dohHost() {
  const resolver = dohInstances.val[0]?.resolver;
  if (!resolver) return '';

  try {
    return new URL(resolver).host;
  } catch {
    return resolver;
  }
}

/** @returns {string[]} */
function activeAdblockLists() {
  return adblockLists.val
    .filter((list) => list.enabled && list.action === 'block')
    .map((list) => list.name);
}

/** @returns {number} */
function blockedDomainCount() {
  return Number(adblockStatus.val?.entries ?? 0);
}

/** @returns {{ active: boolean, online: number }} */
function wireguardState() {
  return {
    active: Boolean(wgInterface.val?.up),
    online: wgPeers.val.filter((peer) => peerOnline(peer)).length,
  };
}

/** @returns {{ domain: string, active: number, total: number }} */
function ddnsState() {
  const running = ddnsServices.val.filter(
    (service) => service.enabled && Boolean(ddnsStatus.val[service.key]?.pid),
  );
  const domain =
    running[0]?.domain ||
    running[0]?.lookupHost ||
    ddnsServices.val[0]?.domain ||
    ddnsServices.val[0]?.lookupHost ||
    '';

  return { domain, active: running.length, total: ddnsServices.val.length };
}

/** @returns {string} */
function ntsServer() {
  const source =
    chronySources.val.find((item) => item.enabled && item.nts) ??
    chronySources.val.find((item) => item.enabled && item.type === 'server');
  return source?.hostname ?? '';
}

/**
 * @param {string} value
 * @returns {string}
 */
function offloadingLabel(value) {
  if (value === 'hardware') return t('fw.hardware');
  if (value === 'software') return t('fw.software');
  if (value === 'none') return t('fw.none');
  return '—';
}

/**
 * @param {Record<string, any>} values
 * @returns {'none' | 'software' | 'hardware'}
 */
function offloadingFrom(values) {
  const defaults = Object.values(values).find(
    (value) =>
      value &&
      typeof value === 'object' &&
      ('flow_offloading' in value || 'flow_offloading_hw' in value),
  );

  if (!defaults) return 'none';
  if (String(defaults.flow_offloading_hw ?? '') === '1') return 'hardware';
  if (String(defaults.flow_offloading ?? '') === '1') return 'software';
  return 'none';
}

/**
 * @returns {string}
 */
function wanAddress() {
  const wan = findWan();
  if (!wan) return '—';

  const v4 = wan['ipv4-address']?.[0]?.address;
  if (v4) return String(v4);

  const v6 = wan['ipv6-address']?.[0]?.address;
  return v6 ? String(v6) : '—';
}

/**
 * @param {string} address
 * @returns {'public' | 'private' | 'cgnat' | 'unknown'}
 */
function addressScope(address) {
  if (!address || address === '—') return 'unknown';
  if (!address.includes('.')) return 'public';

  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(address)) return 'cgnat';
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address)) return 'private';
  return 'public';
}

/**
 * Kernel temperature values are reported in millidegrees Celsius; Loongson
 * and a few other drivers use decidegrees.
 * @param {unknown} value
 * @returns {number | null}
 */
function toCelsius(value) {
  const raw = Number(String(value ?? '').trim());
  if (!Number.isFinite(raw) || raw <= 0) return null;
  if (raw >= 1000) return raw / 1000;
  if (raw >= 100) return raw / 10;
  return raw;
}

/**
 * Once a source is found it is read on every refresh. When no source exists,
 * mana probes once and stops until the page is reloaded, so a router without
 * a sensor is not asked every 2 s.
 * @type {{ kind: 'dashboard' } | { kind: 'zones', sources: Array<{ base: string, label: string }> } | { kind: 'none' } | null}
 */
let sensorPlan = null;
let thermalMisses = 0;

/**
 * @returns {Promise<{ celsius: number, label: string } | null>}
 */
async function dashboardTemperature() {
  const reply = await call('luci.dashboard.temperature', 'read', {
    since: 0,
    id: '',
  });
  const sensors = Array.isArray(reply?.sensors)
    ? reply.sensors.filter((/** @type {any} */ sensor) =>
        Number.isFinite(sensor?.celsius),
      )
    : [];
  const preferred =
    sensors.find((/** @type {any} */ sensor) => sensor.category === 'cpu') ??
    sensors.find((/** @type {any} */ sensor) => sensor.category === 'soc') ??
    sensors[0];

  return preferred
    ? {
        celsius: Number(preferred.celsius),
        label: String(preferred.label ?? preferred.category ?? ''),
      }
    : null;
}

/**
 * Discover thermal zones once. Reading type here avoids re-reading it on
 * every refresh.
 * @returns {Promise<Array<{ base: string, label: string }>>}
 */
async function discoverThermalSources() {
  /** @type {string[]} */
  const zones = [];

  try {
    const listing = await call('file', 'list', { path: '/sys/class/thermal' });
    for (const entry of Array.isArray(listing?.entries) ? listing.entries : []) {
      const name = String(entry?.name ?? '');
      if (/^thermal_zone\d+$/.test(name)) zones.push(name);
    }
  } catch {
    return [];
  }

  zones.sort();

  /** @type {Array<{ base: string, label: string }>} */
  const sources = [];

  for (const zone of zones) {
    const base = `/sys/class/thermal/${zone}`;

    try {
      const typeReply = await call('file', 'read', {
        path: `${base}/type`,
        base64: false,
      });
      sources.push({
        base,
        label: String(typeReply?.data ?? '').trim() || zone,
      });
    } catch {
      // Unreadable zone: skip it.
    }
  }

  return sources;
}

/**
 * @param {Array<{ base: string, label: string }>} sources
 * @returns {Promise<{ celsius: number, label: string } | null>}
 */
async function readThermalSources(sources) {
  /** @type {{ celsius: number, label: string } | null} */
  let fallback = null;
  let found = false;

  for (const source of sources) {
    try {
      const reply = await call('file', 'read', {
        path: `${source.base}/temp`,
        base64: false,
      });
      const celsius = toCelsius(reply?.data);
      if (celsius == null) continue;

      found = true;
      const value = { celsius, label: source.label };

      if (/cpu|soc/i.test(source.label)) return value;
      fallback ??= value;
    } catch {
      // Unreadable zone: try the next one.
    }
  }

  if (!found) {
    thermalMisses += 1;
    // A sensor that disappeared should not cost a read on every refresh.
    if (thermalMisses >= 3) sensorPlan = { kind: 'none' };
  } else {
    thermalMisses = 0;
  }

  return fallback;
}

/**
 * Prefer luci-mod-dashboard, then the kernel thermal class. A negative
 * result is final for the session; reload the page to probe again.
 * @returns {Promise<{ celsius: number, label: string } | null>}
 */
async function currentTemperature() {
  if (sensorPlan === null) {
    try {
      const value = await dashboardTemperature();
      if (value) {
        sensorPlan = { kind: 'dashboard' };
        return value;
      }
    } catch {
      // luci-mod-dashboard not installed.
    }

    const sources = await discoverThermalSources();
    if (sources.length) {
      sensorPlan = { kind: 'zones', sources };
      return readThermalSources(sources);
    }

    // No source at all: stop probing until the page is reloaded.
    sensorPlan = { kind: 'none' };
    return null;
  }

  if (sensorPlan.kind === 'none') return null;

  if (sensorPlan.kind === 'dashboard') {
    try {
      const value = await dashboardTemperature();
      if (value) return value;
    } catch {
      // Module went away.
    }
    // The source was found at login but stopped answering: do not probe again.
    sensorPlan = { kind: 'none' };
    return null;
  }

  return readThermalSources(sensorPlan.sources);
}

/**
 * @returns {any | undefined}
 */
function findWan() {
  const list = interfaces.val;
  return (
    list.find((iface) => iface.interface === 'wan') ??
    list.find((iface) => /^w(an|wan)/.test(iface.interface ?? '')) ??
    list.find(
      (iface) =>
        iface.up &&
        iface.interface !== 'lan' &&
        iface.interface !== 'loopback' &&
        iface.interface !== 'wan6',
    )
  );
}

/** @returns {number} */
function activeCount() {
  return interfaces.val.filter((iface) => iface.up).length;
}

/** @returns {number} */
function memoryUsed() {
  const memory = info.val?.memory;
  if (!memory?.total) return 0;

  return Math.max(
    0,
    (memory.total ?? 0) - (memory.free ?? 0) - (memory.buffered ?? 0) - (memory.cached ?? 0),
  );
}

/** @returns {number} */
function memoryPercent() {
  return percent(memoryUsed(), info.val?.memory?.total ?? 0);
}

/**
 * @param {number} epoch
 * @returns {string}
 */
function formatLocalTime(epoch) {
  const zone = String(systemConfig.val?.zonename ?? '').replaceAll(' ', '_');
  const hourCycle =
    systemConfig.val?.clock_hourcycle === 'h12'
      ? 'h12'
      : systemConfig.val?.clock_hourcycle === 'h23'
        ? 'h23'
        : undefined;

  /** @type {Intl.DateTimeFormatOptions} */
  const options = {
    dateStyle: 'medium',
    timeStyle: 'short',
    hourCycle,
  };

  if (zone) options.timeZone = zone;

  try {
    return new Intl.DateTimeFormat(undefined, options).format(new Date(epoch * 1000));
  } catch {
    return new Date(epoch * 1000).toISOString();
  }
}

/** @returns {number} */
function currentLocalEpoch() {
  return (unixtime.val || 0) + Math.floor((now.val - fetchedAt) / 1000);
}

/** @returns {number} */
function uptime() {
  return (info.val?.uptime ?? 0) + Math.floor((now.val - fetchedAt) / 1000);
}

/**
 * @param {any} iface
 * @returns {number}
 */
function interfaceUptime(iface) {
  return (iface.uptime ?? 0) + Math.floor((now.val - fetchedAt) / 1000);
}

/**
 * @param {string} key
 * @param {number} value
 * @returns {void}
 */
function appendHistory(key, value) {
  const current = history.val;
  current[key] = [...current[key], value].slice(-HISTORY_POINTS);
  history.val = { ...current };
}

/**
 * @param {any} wan
 * @param {number} at
 * @returns {void}
 */
function sampleWan(wan, at) {
  const rx = Number(wan?.statistics?.rx_bytes ?? 0);
  const tx = Number(wan?.statistics?.tx_bytes ?? 0);
  let rateRx = 0;
  let rateTx = 0;

  if (lastWan.at && at > lastWan.at && rx >= lastWan.rx && tx >= lastWan.tx) {
    const seconds = (at - lastWan.at) / 1000;
    rateRx = (rx - lastWan.rx) / seconds;
    rateTx = (tx - lastWan.tx) / seconds;
  }

  lastWan = { rx, tx, at, rateRx, rateTx };
}

const SERVICES_REFRESH_MS = 30_000;
let servicesAt = 0;
let offloadingAt = 0;

/** @returns {Promise<void>} */
async function loadOverviewServices() {
  if (Date.now() - servicesAt >= SERVICES_REFRESH_MS) {
    servicesAt = Date.now();
    await Promise.allSettled([
      loadAdblock(),
      loadDdns(),
      loadDoh(),
      loadChrony(),
      loadWireguard(),
    ]);
  }

  if (Date.now() - offloadingAt >= SERVICES_REFRESH_MS) {
    offloadingAt = Date.now();

    try {
      const reply = await call('uci', 'get', { config: 'firewall' });
      offloading.val = offloadingFrom(reply?.values ?? {});
    } catch {
      offloading.val = '';
    }
  }
}

/** @returns {Promise<void>} */
async function loadDashboard() {
  if (loading.val) return;

  loading.val = true;
  error.val = '';

  try {
    const [replies, temperatureReply] = await Promise.all([
      batch([
        { object: 'system', method: 'info' },
        { object: 'network.interface', method: 'dump' },
        { object: 'uci', method: 'get', params: { config: 'system' } },
        { object: 'luci', method: 'getUnixtime' },
        { object: 'uci', method: 'get', params: { config: 'dhcp' } },
      ]),
      currentTemperature(),
    ]);
    const [infoReply, dumpReply, configReply, timeReply, dhcpReply] = replies;

    info.val = infoReply;
    interfaces.val = dumpReply?.interface ?? [];
    temperature.val = temperatureReply;

    const upstreams = dnsmasqUpstreams(dhcpReply?.values ?? {});
    const wanDns = Array.isArray(findWan()?.['dns-server'])
      ? findWan()['dns-server'].map(String)
      : [];
    dnsCurrent.val = upstreams.length ? upstreams : wanDns;

    const values = configReply?.values ?? {};
    const systemSections = Object.values(values).filter(
      (value) => value && typeof value === 'object',
    );

    systemConfig.val =
      systemSections.find(
        (value) => /** @type {any} */ (value).zonename != null,
      ) ??
      systemSections.find(
        (value) => /** @type {any} */ (value).timezone != null,
      ) ??
      values['@system[0]'] ??
      values.system ??
      (values.hostname ? values : {});

    const epoch = Number(timeReply?.result ?? timeReply ?? 0);
    unixtime.val = epoch || Math.floor(Date.now() / 1000);
    fetchedAt = Date.now();
    tick++;

    void loadOverviewServices();

    const at = Date.now();
    const wan = findWan();
    sampleWan(wan, at);

    appendHistory('load1', Number(info.val?.load?.[0] ?? 0));
    appendHistory('load5', Number(info.val?.load?.[1] ?? 0));
    appendHistory('load15', Number(info.val?.load?.[2] ?? 0));
    appendHistory('memory', memoryPercent());
    appendHistory('rx', lastWan.rateRx);
    appendHistory('tx', lastWan.rateTx);

    // Clients and WireGuard peers change less often; fetch them every other poll.
    if (tick % 2 === 1) {
      const [leases, wg] = await Promise.allSettled([
        call('luci-rpc', 'getDHCPLeases'),
        call('luci.wireguard', 'getWgInstances'),
      ]);

      if (leases.status === 'fulfilled') wired.val = clientsFromLeases(leases.value);
      if (wg.status === 'fulfilled') vpn.val = peersFromWireGuard(wg.value);
    }
  } catch (err) {
    error.val = err instanceof Error ? err.message : String(err);
  } finally {
    loading.val = false;
  }
}

/** @returns {void} */
function start() {
  if (started) return;
  started = true;

  void loadDashboard();
  void loadAliases();

  document.addEventListener('mana:refresh', () => {
    if (route.val === '/' && !document.hidden && !editingAlias.val) {
      void loadDashboard();
    }
  });

  window.setInterval(() => {
    now.val = Date.now();
  }, 10000);
}

/** @returns {HTMLElement} */
function pageHead() {
  return div(
    { class: 'page-head' },
    div(
      div({ class: 'breadcrumb' }, t('dashboard.breadcrumb')),
      h2({ class: 'page-title' }, t('dashboard.title')),
      p(
        { class: 'page-sub' },
        () =>
          systemConfig.val?.description ||
          board.val?.release?.description ||
          t('dashboard.subtitle'),
      ),
    ),
    span(
      { class: 'live-pill' },
      span({ class: 'dot' }),
      () => t('dashboard.liveInterval', { seconds: refreshMs.val / 1000 }),
    ),
  );
}

/** @returns {HTMLElement} */
function skeleton() {
  return div(
    { class: 'dashboard-skeleton' },
    div(
      { class: 'tiles' },
      [0, 1, 2, 3, 4, 5].map(() => div({ class: 'tile skeleton-tile' })),
    ),
    div({ class: 'panel skeleton-panel' }),
  );
}

/** @returns {HTMLElement} */
function errorAlert() {
  return div(
    { class: 'alert', role: 'alert' },
    icon('alert', 17),
    span(t('dashboard.error', { error: error.val })),
    button(
      { class: 'btn small', type: 'button', onclick: () => loadDashboard() },
      t('common.retry'),
    ),
  );
}

/** @returns {HTMLElement} */
function tiles() {
  return div(
    { class: 'tiles' },
    section(
      { class: 'tile' },
      div({ class: 'tile-k' }, icon('globe', 15), t('dashboard.publicIp')),
      div({ class: 'tile-v mono ip' }, () => wanAddress()),
      div(
        { class: 'tile-sub' },
        () => {
          const scope = addressScope(wanAddress());
          const status = findWan()?.up
            ? t('dashboard.online')
            : t('dashboard.offline');
          const label =
            scope === 'cgnat'
              ? t('dashboard.cgnat')
              : scope === 'private'
                ? t('dashboard.privateWan')
                : scope === 'public'
                  ? t('dashboard.wanIpv4')
                  : t('dashboard.noWanIp');

          return `${status} · ${label}`;
        },
      ),
    ),
    section(
      { class: 'tile' },
      div({ class: 'tile-k' }, icon('network', 15), t('dashboard.dns')),
      div({ class: 'tile-v mono ip' }, () => dnsCurrent.val[0] || '—'),
      div(
        { class: 'tile-sub' },
        () => {
          if (!dnsCurrent.val.length) return t('dashboard.dnsUnavailable');
          if (dnsCurrent.val.length === 1) return t('dashboard.dnsCurrent');
          return `+${dnsCurrent.val.length - 1} ${t('dashboard.more')}`;
        },
      ),
    ),
    section(
      { class: 'tile' },
      div({ class: 'tile-k' }, icon('lock', 15), t('dashboard.doh')),
      div({ class: 'tile-v mono ip' }, () => dohHost() || '—'),
      div(
        { class: 'tile-sub' },
        () => {
          if (!dohInstances.val.length) return t('dashboard.dohUnavailable');
          return dohStatus.val?.running
            ? t('dashboard.dohActive')
            : t('dashboard.dohStopped');
        },
      ),
    ),
    section(
      { class: 'tile' },
      div({ class: 'tile-k' }, icon('network', 15), t('dashboard.interfaces')),
      div(
        { class: 'tile-v' },
        () => activeCount(),
        small(() => ` / ${interfaces.val.length}`),
      ),
      div(
        { class: 'meter' },
        i({ style: () => `width:${percent(activeCount(), interfaces.val.length)}%` }),
      ),
    ),
    section(
      { class: 'tile' },
      div({ class: 'tile-k' }, icon('system', 15), t('dashboard.loadShort')),
      div(
        { class: 'tile-v mono' },
        () => info.val?.load?.map((value) => value.toFixed(2)).join(', ') ?? '—',
      ),
      div({ class: 'tile-sub' }, t('dashboard.loadSub')),
    ),
    section(
      { class: 'tile' },
      div({ class: 'tile-k' }, icon('memory', 15), t('dashboard.memory')),
      div({ class: 'tile-v' }, () => `${memoryPercent()}%`),
      div(
        { class: 'meter' },
        i({ style: () => `width:${memoryPercent()}%` }),
      ),
      div(
        { class: 'tile-sub' },
        () => t('dashboard.memorySub', {
          used: formatBytes(memoryUsed()),
          total: formatBytes(info.val?.memory?.total),
        }),
      ),
    ),
    section(
      { class: 'tile' },
      div({ class: 'tile-k' }, icon('arrow-down', 15), t('dashboard.wanTraffic')),
      div({ class: 'tile-v mono' }, () => formatRate(lastWan.rateRx + lastWan.rateTx)),
      div(
        { class: 'tile-sub' },
        () => `${t('dashboard.rx')} ${formatRate(lastWan.rateRx)} · ${t('dashboard.tx')} ${formatRate(lastWan.rateTx)}`,
      ),
    ),
    section(
      { class: 'tile' },
      div({ class: 'tile-k' }, icon('clock', 15), t('dashboard.uptime')),
      div({ class: 'tile-v' }, () => formatUptime(uptime())),
      div({ class: 'tile-sub' }, t('dashboard.uptimeSub')),
    ),
    () =>
      temperature.val
        ? section(
            { class: 'tile' },
            div(
              { class: 'tile-k' },
              icon('temperature', 15),
              t('dashboard.temperature'),
            ),
            div(
              { class: 'tile-v' },
              `${temperature.val.celsius.toFixed(1)} °C`,
            ),
            div(
              { class: 'tile-sub' },
              temperature.val.label || t('dashboard.temperatureUnavailable'),
            ),
          )
        : null,
  );
}

/** @returns {HTMLElement} */
function routerPanel() {
  const wan = () => findWan();

  return section(
    { class: 'panel' },
    div({ class: 'panel-h' }, h2(t('dashboard.thisRouter'))),
    div(
      { class: 'panel-b' },
      div(
        { class: 'router-hero' },
        div({ class: 'router-icon' }, icon('network', 22)),
        div(
          b(() => board.val?.model ?? 'Router'),
          small({ class: 'mono' }, () => board.val?.hostname ?? '—'),
        ),
      ),
      dl(
        { class: 'kv' },
        dt(t('dashboard.model')),
        dd(() => board.val?.model ?? '—'),
        dt(t('system.hostname')),
        dd({ class: 'mono' }, () => board.val?.hostname ?? '—'),
        dt(t('system.localTime')),
        dd({ class: 'mono' }, () => formatLocalTime(currentLocalEpoch())),
        dt(t('system.timezone')),
        dd(
          { class: 'mono' },
          () => systemConfig.val?.zonename || systemConfig.val?.timezone || '—',
        ),
        dt(t('dashboard.system')),
        dd(() => board.val?.system ?? '—'),
        dt(t('dashboard.kernel')),
        dd({ class: 'mono' }, () => board.val?.kernel ?? '—'),
        dt(t('dashboard.firmware')),
        dd(() => board.val?.release?.version ?? '—'),
        dt(t('dashboard.target')),
        dd({ class: 'mono' }, () => board.val?.release?.target ?? '—'),
        dt(t('interfaces.gateway')),
        dd({ class: 'mono' }, () => wan()?.route?.[0]?.nexthop ?? wan()?.gateway ?? '—'),
        dt(t('dashboard.dns')),
        dd({ class: 'mono' }, () => dnsCurrent.val.join(', ') || '—'),
        dt(t('dashboard.load')),
        dd(
          { class: 'mono' },
          () =>
            info.val?.load?.map((value) => value.toFixed(2)).join(', ') ?? '—',
        ),
        dt(t('dashboard.memory')),
        dd(() => t('dashboard.memoryUsed', { percent: `${memoryPercent()}%` })),
        dt(t('dashboard.adblock')),
        dd(() => activeAdblockLists().join(', ') || '—'),
        dt(t('dashboard.blockedDomains')),
        dd(
          { class: 'mono' },
          () => (blockedDomainCount() ? formatCount(blockedDomainCount()) : '—'),
        ),
        dt(t('dashboard.wireguard')),
        dd(() => {
          const state = wireguardState();
          return state.active
            ? t('dashboard.wgActive', { count: state.online })
            : t('dashboard.wgInactive');
        }),
        dt(t('dashboard.ddns')),
        dd(() => {
          const state = ddnsState();
          if (!state.domain) return '—';
          return t(
            state.active ? 'dashboard.ddnsActive' : 'dashboard.ddnsInactive',
            { domain: state.domain },
          );
        }),
        dt(t('dashboard.nts')),
        dd({ class: 'mono' }, () => ntsServer() || '—'),
        dt(t('dashboard.offloading')),
        dd(() => offloadingLabel(offloading.val)),
      ),
    ),
  );
}

/** @returns {HTMLElement} */
function topologyPanel() {
  return section(
    { class: 'panel' },
    div({ class: 'panel-h' }, h2(t('dashboard.topology'))),
    div(
      { class: 'panel-b' },
      () =>
        topology({
          wanAddress: primaryAddress(findWan()),
          lanClients: wired.val,
          vpnPeers: vpn.val,
          aliases: aliases.val,
        }),
    ),
  );
}

/** @returns {HTMLElement} */
function chartPanel(title, sub, chart) {
  return section(
    { class: 'panel chart-panel' },
    div({ class: 'panel-h' }, h2(title), span({ class: 'sub' }, sub)),
    div({ class: 'panel-b' }, chart),
  );
}

/** @returns {HTMLElement} */
function charts() {
  return div(
    { class: 'charts-grid' },
    chartPanel(
      t('dashboard.loadChart'),
      t('dashboard.loadChartSub'),
      lineChart({
        series: () => [
          {
            label: t('dashboard.load1'),
            values: history.val.load1,
            variant: 'accent',
            format: (value) => value.toFixed(2),
          },
          {
            label: t('dashboard.load5'),
            values: history.val.load5,
            variant: 'muted',
            format: (value) => value.toFixed(2),
          },
          {
            label: t('dashboard.load15'),
            values: history.val.load15,
            variant: 'dim',
            format: (value) => value.toFixed(2),
          },
        ],
      }),
    ),
    chartPanel(
      t('dashboard.memoryChart'),
      t('dashboard.memoryChartSub'),
      lineChart({
        series: () => [
          {
            label: t('dashboard.memory'),
            values: history.val.memory,
            variant: 'good',
            format: (value) => `${Math.round(value)}%`,
          },
        ],
        max: 100,
      }),
    ),
    chartPanel(
      t('dashboard.trafficChart'),
      t('dashboard.trafficChartSub'),
      lineChart({
        series: () => [
          {
            label: t('dashboard.rx'),
            values: history.val.rx,
            variant: 'rx',
            format: formatRate,
          },
          {
            label: t('dashboard.tx'),
            values: history.val.tx,
            variant: 'tx',
            format: formatRate,
          },
        ],
      }),
    ),
  );
}

/** @returns {HTMLElement} */
function clientsPanel() {
  const clients = () => mergeClients(wired.val, vpn.val);

  /**
   * @param {import('../lib/clients.js').Client} client
   * @returns {string}
   */
  function aliasKey(client) {
    return (client.mac !== '—' ? client.mac : client.id).toLowerCase();
  }

  /**
   * @param {import('../lib/clients.js').Client} client
   * @returns {void}
   */
  function startAliasEdit(client) {
    const key = aliasKey(client);
    editingAlias.val = key;
    aliasDraft.val = aliases.val[key] ?? '';
    aliasError.val = '';
  }

  /** @returns {void} */
  function cancelAlias() {
    if (aliasBusy.val) return;
    editingAlias.val = '';
  }

  /**
   * @param {import('../lib/clients.js').Client} client
   * @returns {Promise<void>}
   */
  async function saveClientAlias(client) {
    if (aliasBusy.val) return;

    aliasBusy.val = true;
    aliasError.val = '';

    try {
      await persistAlias(aliasKey(client), aliasDraft.val);
      editingAlias.val = '';
    } catch (err) {
      aliasError.val = t('dashboard.aliasError', {
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      aliasBusy.val = false;
    }
  }

  return section(
    { class: 'panel' },
    div(
      { class: 'panel-h' },
      h2(t('dashboard.clients')),
      span({ class: 'sub' }, () =>
        clients().length === 1
          ? t('dashboard.oneDevice')
          : t('dashboard.clientsCount', { count: clients().length }),
      ),
    ),
    () =>
      aliasError.val
        ? div(
            { class: 'alert alias-alert', role: 'alert' },
            icon('alert', 16),
            span(aliasError),
          )
        : null,
    div(
      { class: 'table-wrap' },
      table(
        thead(
          tr(
            th(t('dashboard.device')),
            th(t('dashboard.connection')),
            th(t('dashboard.ip')),
            th(t('dashboard.mac')),
            th(t('dashboard.lastSeenLease')),
            th(t('dashboard.state')),
          ),
        ),
        tbody(
          clients().map((client) => {
            const key = aliasKey(client);
            const alias = aliases.val[key];

            return tr(
              td(
                div(
                  { class: 'iface-name' },
                  span(
                    { class: 'iface-icon' },
                    icon(client.connection === 'vpn' ? 'network' : 'plug', 16),
                  ),
                  () => {
                    if (editingAlias.val !== key) {
                      return span(
                        b(
                          {
                            class: 'client-name',
                            title: t('dashboard.aliasHint'),
                            onclick: () => startAliasEdit(client),
                          },
                          alias || client.name,
                        ),
                        alias ? small({ class: 'mono' }, client.name) : null,
                      );
                    }

                    const field = input({
                      class: 'alias-input',
                      type: 'text',
                      value: aliasDraft,
                      placeholder: client.name,
                      maxlength: 64,
                      disabled: aliasBusy,
                      oninput: (/** @type {Event} */ event) => {
                        if (event.target instanceof HTMLInputElement) {
                          aliasDraft.val = event.target.value;
                        }
                      },
                      onkeydown: (/** @type {KeyboardEvent} */ event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          void saveClientAlias(client);
                        } else if (event.key === 'Escape') {
                          event.preventDefault();
                          cancelAlias();
                        }
                      },
                      onblur: () => {
                        if (editingAlias.val === key && !aliasBusy.val) cancelAlias();
                      },
                    });

                    queueMicrotask(() => {
                      field.focus();
                      field.select();
                    });

                    return field;
                  },
                ),
              ),
              td(
                span(
                  { class: `badge ${client.connection}` },
                  span({ class: 'dot' }),
                  client.connection === 'vpn' ? t('dashboard.vpn') : t('dashboard.wired'),
                ),
              ),
              td({ class: 'mono' }, client.ip),
              td(
                { class: 'mono muted' },
                client.mac === '—' ? t('dashboard.noMacVpn') : client.mac,
              ),
              td(
                { class: 'muted' },
                client.connection === 'vpn'
                  ? formatLastSeen(client.handshake)
                  : formatLeaseRemaining(client.expires),
              ),
              td(
                span(
                  { class: `badge ${client.online ? 'ok' : 'off'}` },
                  span({ class: 'dot' }),
                  client.online ? t('dashboard.online') : t('dashboard.offline'),
                ),
              ),
            );
          }),
        ),
      ),
    ),
  );
}

/** @returns {HTMLElement} */
function interfacesPanel() {
  return section(
    { class: 'panel' },
    div(
      { class: 'panel-h' },
      h2(t('dashboard.interfaces')),
      span(
        { class: 'sub' },
        () => t('dashboard.activeOf', { active: activeCount(), total: interfaces.val.length }),
      ),
    ),
    div(
      { class: 'table-wrap' },
      table(
        thead(
          tr(
            th(t('dashboard.interface')),
            th(t('dashboard.state')),
            th(t('dashboard.protocol')),
            th(t('dashboard.address')),
            th(t('dashboard.traffic')),
            th(t('dashboard.upSince')),
          ),
        ),
        tbody(
          interfaces.val.map((iface) =>
            tr(
              td(
                div(
                  { class: 'iface-name' },
                  span({ class: 'iface-icon' }, icon('plug', 16)),
                  span(
                    b({ class: 'mono' }, iface.interface ?? '—'),
                    small({ class: 'mono' }, iface.device ?? ''),
                  ),
                ),
              ),
              td(
                span(
                  { class: `badge ${iface.up ? 'ok' : 'off'}` },
                  span({ class: 'dot' }),
                  iface.up ? t('common.up') : t('common.down'),
                ),
              ),
              td(iface.proto ?? '—'),
              td({ class: 'mono' }, primaryAddress(iface)),
              td(
                div(
                  { class: 'traffic' },
                  span(icon('arrow-down', 13), formatBytes(iface.statistics?.rx_bytes)),
                  span(icon('arrow-up', 13), formatBytes(iface.statistics?.tx_bytes)),
                ),
              ),
              td(
                { class: 'muted' },
                iface.up ? () => formatUptime(interfaceUptime(iface)) : '—',
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

/** @returns {HTMLElement} */
function content() {
  return div(
    tiles(),
    div({ class: 'dashboard-grid' }, topologyPanel(), routerPanel()),
    charts(),
    div(
      { class: 'dashboard-stack' },
      clientsPanel(),
      interfacesPanel(),
    ),
  );
}

/**
 * @returns {HTMLElement}
 */
export function dashboard() {
  start();

  return div(
    pageHead(),
    () =>
      error.val
        ? errorAlert()
        : loading.val && !info.val
          ? skeleton()
          : content(),
  );
}

registerDiagnostics(
  '/',
  () => ({
    error: error.val,
    board: board.val,
    system: systemConfig.val,
    info: info.val,
    interfaces: interfaces.val,
    clients: mergeClients(wired.val, vpn.val),
    aliases: aliases.val,
    temperature: temperature.val,
    dns: dnsCurrent.val,
    doh: { instances: dohInstances.val, status: dohStatus.val },
    adblock: { lists: adblockLists.val, status: adblockStatus.val },
    wireguard: { interface: wgInterface.val, peers: wgPeers.val },
    ddns: { services: ddnsServices.val, status: ddnsStatus.val },
    chrony: { sources: chronySources.val },
    offloading: offloading.val,
  }),
  () => Boolean(error.val),
);
