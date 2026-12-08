import van from '../vendor/van.js';
import { topology } from '../components/topology.js';
import { icon } from '../components/icons.js';
import { aliases, loadAliases, stageAlias } from '../lib/aliases.js';
import { clientsFromLeases, mergeClients, peersFromWireGuard } from '../lib/clients.js';
import { formatBytes, formatPercent, formatUptime, percent } from '../lib/format.js';
import { t } from '../lib/i18n.js';
import { batch, call } from '../lib/rpc.js';
import { route } from '../lib/router.js';
import { board } from '../lib/system.js';

const { div, section, span, p, b, small, h2, i, button, input, dl, dt, dd, table, thead, tbody, tr, th, td } = van.tags;

const info = van.state(/** @type {any} */ (null));
const systemConfig = van.state(/** @type {any} */ (null));
const unixtime = van.state(0);
const interfaces = van.state(/** @type {any[]} */ ([]));
const wired = van.state(/** @type {import('../lib/clients.js').Client[]} */ ([]));
const vpn = van.state(/** @type {import('../lib/clients.js').Client[]} */ ([]));
const loading = van.state(false);
const error = van.state('');
const now = van.state(Date.now());
const editingClient = van.state('');
const aliasDraft = van.state('');
const aliasError = van.state('');

let fetchedAt = Date.now();
let tick = 0;
let started = false;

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
  const zone = String(systemConfig.val?.zonename ?? 'UTC').replaceAll(' ', '_');
  const hourCycle =
    systemConfig.val?.clock_hourcycle === 'h12'
      ? 'h12'
      : systemConfig.val?.clock_hourcycle === 'h23'
        ? 'h23'
        : undefined;

  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
      hourCycle,
      timeZone: zone,
    }).format(new Date(epoch * 1000));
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
 * @returns {Promise<void>}
 */
async function loadDashboard() {
  if (loading.val) return;

  loading.val = true;
  error.val = '';

  try {
    const [infoReply, dumpReply, configReply, timeReply] = await batch([
      { object: 'system', method: 'info' },
      { object: 'network.interface', method: 'dump' },
      { object: 'uci', method: 'get', params: { config: 'system' } },
      { object: 'luci', method: 'getUnixtime' },
    ]);

    info.val = infoReply;
    interfaces.val = dumpReply?.interface ?? [];

    const values = configReply?.values ?? {};
    systemConfig.val =
      values['@system[0]'] ??
      values.system ??
      (values.hostname ? values : {});

    const epoch = Number(timeReply?.result ?? timeReply ?? 0);
    unixtime.val = epoch || Math.floor(Date.now() / 1000);
    fetchedAt = Date.now();
    tick++;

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
    if (route.val === '/' && !document.hidden && !editingClient.val) {
      void loadDashboard();
    }
  });

  window.setInterval(() => {
    now.val = Date.now();
  }, 1000);
}

/**
 * @param {import('../lib/clients.js').Client} client
 * @returns {void}
 */
function startAliasEdit(client) {
  editingClient.val = client.id;
  aliasDraft.val = '';
  aliasError.val = '';
}

/** @returns {void} */
function cancelAlias() {
  editingClient.val = '';
  aliasError.val = '';
}

/**
 * @param {import('../lib/clients.js').Client} client
 * @returns {Promise<void>}
 */
async function saveAlias(client) {
  try {
    await stageAlias(client.id, aliasDraft.val.trim());
    editingClient.val = '';
  } catch (err) {
    aliasError.val = t('dashboard.aliasError', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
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
    span({ class: 'live-pill' }, span({ class: 'dot' }), t('dashboard.live')),
  );
}

/** @returns {HTMLElement} */
function skeleton() {
  return div(
    { class: 'dashboard-skeleton' },
    div(
      { class: 'tiles' },
      [0, 1, 2, 3, 4].map(() => div({ class: 'tile skeleton-tile' })),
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
      div({ class: 'tile-k' }, icon('globe', 15), t('dashboard.internet')),
      div(
        { class: () => `tile-v ${findWan()?.up ? 'ok' : 'off'}` },
        () => (findWan()?.up ? t('dashboard.online') : t('dashboard.offline')),
      ),
      div({ class: 'tile-sub mono' }, () => primaryAddress(findWan())),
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
      div({ class: 'tile-k' }, icon('system', 15), t('dashboard.load')),
      div({ class: 'tile-v mono' }, () => info.val?.load?.[0]?.toFixed(2) ?? '—'),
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
      div({ class: 'tile-k' }, icon('clock', 15), t('dashboard.uptime')),
      div({ class: 'tile-v' }, () => formatUptime(uptime())),
      div({ class: 'tile-sub' }, t('dashboard.uptimeSub')),
    ),
  );
}

/** @returns {HTMLElement} */
function routerPanel() {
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
        dd({ class: 'mono' }, () => systemConfig.val?.zonename ?? '—'),
        dt(t('dashboard.system')),
        dd(() => board.val?.system ?? '—'),
        dt(t('dashboard.kernel')),
        dd({ class: 'mono' }, () => board.val?.kernel ?? '—'),
        dt(t('dashboard.firmware')),
        dd(() => board.val?.release?.version ?? '—'),
        dt(t('dashboard.target')),
        dd({ class: 'mono' }, () => board.val?.release?.target ?? '—'),
        dt(t('dashboard.load')),
        dd({ class: 'mono' }, () => info.val?.load?.map((value) => value.toFixed(2)).join('  ') ?? '—'),
        dt(t('dashboard.memory')),
        dd(() => t('dashboard.memoryUsed', { percent: `${memoryPercent()}%` })),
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
        }),
    ),
  );
}

/** @returns {HTMLElement} */
function clientsPanel() {
  const clients = () => mergeClients(wired.val, vpn.val);

  return section(
    { class: 'panel' },
    div(
      { class: 'panel-h' },
      h2(t('dashboard.clients')),
      span({ class: 'sub' }, () => t('dashboard.clientsCount', { count: clients().length })),
    ),
    () =>
      aliasError.val
        ? div({ class: 'alert', role: 'alert' }, icon('alert', 16), span(aliasError))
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
            th(t('dashboard.state')),
          ),
        ),
        tbody(
          clients().map((client) =>
            tr(
              td(
                div(
                  { class: 'iface-name' },
                  span(
                    { class: 'iface-icon' },
                    icon(client.connection === 'vpn' ? 'network' : 'plug', 16),
                  ),
                  () => {
                    if (editingClient.val === client.id) {
                      const field = input({
                        class: 'alias-input',
                        type: 'text',
                        value: aliasDraft,
                        placeholder: t('dashboard.aliasPlaceholder'),
                        oninput: (/** @type {Event} */ event) => {
                          if (event.target instanceof HTMLInputElement) {
                            aliasDraft.val = event.target.value;
                          }
                        },
                        onkeydown: (/** @type {KeyboardEvent} */ event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            void saveAlias(client);
                          } else if (event.key === 'Escape') {
                            event.preventDefault();
                            cancelAlias();
                          }
                        },
                        onblur: () => {
                          if (editingClient.val === client.id) cancelAlias();
                        },
                      });

                      queueMicrotask(() => {
                        field.focus();
                        field.select();
                      });

                      return field;
                    }

                    const alias = aliases.val[client.id];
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
              td({ class: 'mono muted' }, client.mac),
              td(
                span(
                  { class: `badge ${client.online ? 'ok' : 'off'}` },
                  span({ class: 'dot' }),
                  client.online ? t('dashboard.online') : t('dashboard.offline'),
                ),
              ),
            ),
          ),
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
