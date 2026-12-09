// @ts-check

import van from '../vendor/van.js';
import { icon } from '../components/icons.js';
import { pageHeader } from '../components/service-page.js';
import { clientsFromLeases, mergeClients, peersFromWireGuard } from '../lib/clients.js';
import { registerDiagnostics } from '../lib/diagnostics.js';
import {
  formatBytes,
  formatLastSeen,
  formatLeaseRemaining,
  formatUptime,
} from '../lib/format.js';
import { t } from '../lib/i18n.js';
import { route } from '../lib/router.js';
import { call } from '../lib/rpc.js';

const {
  div,
  section,
  h2,
  p,
  span,
  b,
  small,
  table,
  thead,
  tbody,
  tr,
  th,
  td,
} = van.tags;

const MAX_CONNECTIONS = 100;

const interfaces = van.state(/** @type {any[]} */ ([]));
const connections = van.state(/** @type {any[]} */ ([]));
const clients = van.state(/** @type {import('../lib/clients.js').Client[]} */ ([]));
const loading = van.state(false);
const loaded = van.state(false);
const error = van.state('');
const now = van.state(Date.now());

let heartbeat = false;
let fetchedAt = Date.now();

/**
 * @param {any} iface
 * @returns {string}
 */
function primaryAddress(iface) {
  if (!iface) return '—';

  const v4 = iface['ipv4-address']?.[0];
  if (v4?.address) return String(v4.address);

  const v6 = iface['ipv6-address']?.[0];
  return v6?.address ? String(v6.address) : '—';
}

/**
 * @param {any} iface
 * @returns {number}
 */
function interfaceUptime(iface) {
  const base = Number(iface?.uptime ?? 0);
  if (!base) return 0;
  return base + Math.floor((now.val - fetchedAt) / 1000);
}

/**
 * @param {any} reply
 * @returns {any[]}
 */
function conntrackRows(reply) {
  /** @type {any[]} */
  const list = Array.isArray(reply?.result)
    ? reply.result
    : Array.isArray(reply)
      ? reply
      : [];

  return list
    .filter(
      (/** @type {any} */ item) =>
        !(
          (item?.src === '127.0.0.1' && item?.dst === '127.0.0.1') ||
          (item?.src === '::1' && item?.dst === '::1')
        ),
    )
    .sort(
      (/** @type {any} */ a, /** @type {any} */ b) =>
        Number(b?.bytes ?? 0) - Number(a?.bytes ?? 0),
    )
    .slice(0, MAX_CONNECTIONS);
}

/**
 * @returns {any[]}
 */
function routes() {
  /** @type {any[]} */
  const rows = [];

  for (const iface of interfaces.val) {
    for (const [family, key] of /** @type {const} */ ([
      ['IPv4', 'route'],
      ['IPv6', 'route6'],
    ])) {
      const list = Array.isArray(iface?.[key]) ? iface[key] : [];

      for (const item of list) {
        rows.push({
          family,
          iface: iface.interface ?? '—',
          target: String(item?.target ?? '0.0.0.0'),
          mask: Number(item?.mask ?? 0),
          gateway: String(item?.nexthop ?? ''),
          metric: item?.metric == null ? '' : String(item.metric),
          protocol: String(item?.protocol ?? ''),
        });
      }
    }
  }

  return rows.sort((a, b) => {
    if (a.family !== b.family) return a.family === 'IPv4' ? -1 : 1;
    const aDefault = a.mask === 0 ? 0 : 1;
    const bDefault = b.mask === 0 ? 0 : 1;
    if (aDefault !== bDefault) return aDefault - bDefault;
    return a.target.localeCompare(b.target);
  });
}

/**
 * @param {any} item
 * @returns {string}
 */
function routeDestination(item) {
  if (item.mask === 0 && item.target === '0.0.0.0') return '0.0.0.0/0';
  if (item.mask === 0 && item.target === '::') return '::/0';
  return `${item.target}/${item.mask}`;
}

/**
 * @param {string} host
 * @param {number | string | undefined} port
 * @returns {string}
 */
function endpoint(host, port) {
  const address = String(host ?? '') || '—';
  const value = Number(port);

  if (!Number.isFinite(value) || value <= 0) return address;
  return address.includes(':') ? `[${address}]:${value}` : `${address}:${value}`;
}

/** @returns {Promise<void>} */
async function load() {
  if (loading.val) return;

  loading.val = true;
  error.val = '';

  try {
    const [dump, conntrack, leases, wg] = await Promise.allSettled([
      call('network.interface', 'dump'),
      call('luci', 'getConntrackList'),
      call('luci-rpc', 'getDHCPLeases'),
      call('luci.wireguard', 'getWgInstances'),
    ]);

    if (dump.status === 'fulfilled') {
      interfaces.val = dump.value?.interface ?? [];
    }

    if (conntrack.status === 'fulfilled') {
      connections.val = conntrackRows(conntrack.value);
    }

    const wired = leases.status === 'fulfilled' ? clientsFromLeases(leases.value) : [];
    const vpn = wg.status === 'fulfilled' ? peersFromWireGuard(wg.value) : [];
    clients.val = mergeClients(wired, vpn);
    now.val = Date.now();
    fetchedAt = now.val;
  } catch (err) {
    error.val = err instanceof Error ? err.message : String(err);
  } finally {
    loading.val = false;
    loaded.val = true;
  }
}

/** @returns {void} */
function start() {
  if (heartbeat) return;
  heartbeat = true;

  void load();

  document.addEventListener('mana:refresh', () => {
    if (route.val === '/network' && !document.hidden) void load();
  });

  window.setInterval(() => {
    now.val = Date.now();
  }, 10000);
}

/** @returns {HTMLElement} */
function summary() {
  return div(
    { class: 'tiles' },
    section(
      { class: 'tile' },
      div({ class: 'tile-k' }, icon('plug', 15), t('interfaces.title')),
      div(
        { class: 'tile-v' },
        () => interfaces.val.filter((iface) => iface.up).length,
        small(() => ` / ${interfaces.val.length}`),
      ),
      div(
        { class: 'tile-sub' },
        () => t('network.interfacesSub', { active: interfaces.val.filter((iface) => iface.up).length }),
      ),
    ),
    section(
      { class: 'tile' },
      div({ class: 'tile-k' }, icon('network', 15), t('network.connections')),
      div({ class: 'tile-v' }, () => connections.val.length),
      div({ class: 'tile-sub' }, t('network.connectionsSub')),
    ),
    section(
      { class: 'tile' },
      div({ class: 'tile-k' }, icon('user', 15), t('dashboard.clients')),
      div({ class: 'tile-v' }, () => clients.val.length),
      div(
        { class: 'tile-sub' },
        () => t('network.clientsSub', { vpn: clients.val.filter((client) => client.connection === 'vpn').length }),
      ),
    ),
  );
}

/** @returns {HTMLElement} */
function routesPanel() {
  const rows = routes();

  return section(
    { class: 'panel' },
    div(
      { class: 'panel-h' },
      h2(t('network.routes')),
      span({ class: 'sub' }, t('network.routesHint')),
    ),
    div(
      { class: 'table-wrap' },
      table(
        thead(
          tr(
            th(t('network.destination')),
            th(t('interfaces.gateway')),
            th(t('dashboard.interface')),
            th(t('network.metric')),
            th(t('network.family')),
            th(t('dashboard.protocol')),
          ),
        ),
        tbody(
          rows.length
            ? rows.map((item) =>
                tr(
                  td({ class: 'mono' }, routeDestination(item)),
                  td({ class: 'mono' }, item.gateway || t('network.direct')),
                  td({ class: 'mono' }, item.iface),
                  td({ class: 'mono' }, item.metric || '—'),
                  td({ class: 'mono' }, item.family),
                  td({ class: 'mono' }, item.protocol || '—'),
                ),
              )
            : tr(td({ colspan: 6 }, p({ class: 'muted' }, t('network.noRoutes')))),
        ),
      ),
    ),
  );
}

/** @returns {HTMLElement} */
function connectionsPanel() {
  return section(
    { class: 'panel' },
    div(
      { class: 'panel-h' },
      h2(t('network.connections')),
      span({ class: 'sub' }, t('network.connectionsTop', { count: MAX_CONNECTIONS })),
    ),
    div(
      { class: 'table-wrap' },
      table(
        { class: 'ab-table' },
        thead(
          tr(
            th(t('network.family')),
            th(t('dashboard.protocol')),
            th(t('network.source')),
            th(t('network.destination')),
            th(t('dashboard.traffic')),
            th(t('network.packets')),
            th(t('network.timeout')),
          ),
        ),
        tbody(
          connections.val.length
            ? connections.val.map((item) =>
                tr(
                  td({ class: 'mono' }, String(item.layer3 ?? '—').toUpperCase()),
                  td({ class: 'mono' }, String(item.layer4 ?? '—').toUpperCase()),
                  td({ class: 'mono' }, endpoint(item.src, item.sport)),
                  td({ class: 'mono' }, endpoint(item.dst, item.dport)),
                  td({ class: 'mono' }, formatBytes(Number(item.bytes ?? 0))),
                  td({ class: 'mono' }, String(item.packets ?? 0)),
                  td({ class: 'mono' }, item.timeout == null ? '—' : `${item.timeout}s`),
                ),
              )
            : tr(td({ colspan: 7 }, p({ class: 'muted' }, t('network.noConnections')))),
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
      span({ class: 'sub' }, () => String(interfaces.val.length)),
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
          interfaces.val.length
            ? interfaces.val.map((iface) =>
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
              )
            : tr(td({ colspan: 6 }, p({ class: 'muted' }, t('interfaces.noInterfaces')))),
        ),
      ),
    ),
  );
}

/** @returns {HTMLElement} */
function clientsPanel() {
  return section(
    { class: 'panel' },
    div(
      { class: 'panel-h' },
      h2(t('dashboard.clients')),
      span({ class: 'sub' }, () => String(clients.val.length)),
    ),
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
          clients.val.length
            ? clients.val.map((client) =>
                tr(
                  td(b(client.name)),
                  td(
                    span(
                      { class: 'badge neutral' },
                      span({ class: 'dot' }),
                      client.connection === 'vpn' ? t('dashboard.vpn') : t('dashboard.wired'),
                    ),
                  ),
                  td({ class: 'mono' }, client.ip),
                  td({ class: 'mono' }, client.mac === '—' ? t('dashboard.noMacVpn') : client.mac),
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
                ),
              )
            : tr(td({ colspan: 6 }, p({ class: 'muted' }, t('dashboard.noClients')))),
        ),
      ),
    ),
  );
}

/** @returns {HTMLElement} */
function pageContent() {
  return div(
    () =>
      error.val
        ? div(
            { class: 'alert', role: 'alert' },
            icon('alert', 16),
            span(t('network.error', { error: error.val })),
          )
        : null,
    () =>
      !loaded.val
        ? section({ class: 'panel' }, div({ class: 'empty tall' }, div({ class: 'spinner' })))
        : div(
            summary(),
            routesPanel(),
            connectionsPanel(),
            interfacesPanel(),
            clientsPanel(),
          ),
  );
}

/** @returns {HTMLElement} */
export function connectionsPage() {
  start();

  return div(
    { 'data-page': 'network' },
    pageHeader({
      breadcrumb: t('nav.network'),
      title: () => t('network.title'),
      sub: () => t('network.subtitle'),
    }),
    () => {
      // Track the clock so the tables rebuild after every refresh.
      now.val;
      return pageContent();
    },
  );
}

registerDiagnostics(
  '/network',
  () => ({
    loading: loading.val,
    interfaces: interfaces.val,
    routes: routes(),
    connections: connections.val,
    clients: clients.val,
  }),
  () => Boolean(error.val),
);
