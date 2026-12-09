import van from '../vendor/van.js';
import { lineChart } from '../components/chart.js';
import { topology } from '../components/topology.js';
import { icon } from '../components/icons.js';
import { aliases, loadAliases, saveAlias as persistAlias } from '../lib/aliases.js';
import { clientsFromLeases, mergeClients, peersFromWireGuard } from '../lib/clients.js';
import { registerDiagnostics } from '../lib/diagnostics.js';
import {
  formatBytes,
  formatLastSeen,
  formatLeaseRemaining,
  formatRate,
  formatUptime,
  percent,
} from '../lib/format.js';
import { t } from '../lib/i18n.js';
import { refreshMs } from '../lib/refresh.js';
import { batch, call } from '../lib/rpc.js';
import { route } from '../lib/router.js';
import { board } from '../lib/system.js';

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

/** @returns {Promise<void>} */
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
        dt(t('interfaces.dns')),
        dd({ class: 'mono' }, () =>
          (wan()?.['dns-server'] ?? []).join(', ') || '—',
        ),
        dt(t('dashboard.load')),
        dd(
          { class: 'mono' },
          () =>
            info.val?.load?.map((value) => value.toFixed(2)).join(', ') ?? '—',
        ),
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
  }),
  () => Boolean(error.val),
);
