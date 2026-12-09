// @ts-check

import van from '../vendor/van.js';
import uqr from '../vendor/uqr.js';
import { icon } from '../components/icons.js';
import { serviceHeader } from '../components/service-page.js';
import { demoMode } from '../lib/demo.js';
import { registerDiagnostics } from '../lib/diagnostics.js';
import { formatBytes } from '../lib/format.js';
import { t } from '../lib/i18n.js';
import { routerHost } from '../lib/host.js';
import { route } from '../lib/router.js';
import { serviceById } from '../lib/services.js';
import {
  loadWireguard,
  peerConfig,
  peerOnline,
  peerRuntime,
  wgError,
  wgInterface,
  wgLoaded,
  wgPeers,
  wgRuntime,
} from '../lib/wireguard.js';

const { div, section, h2, p, span, b, table, thead, tbody, tr, th, td, dl, dt, dd, details, summary, pre } = van.tags;

const WG = /** @type {import('../lib/services.js').Service} */ (serviceById('wireguard'));

let heartbeat = false;
const openConfigs = new Set();

/** @returns {void} */
function subscribeHeartbeat() {
  if (heartbeat) return;
  heartbeat = true;

  document.addEventListener('mana:refresh', () => {
    if (route.val === '/wireguard' && !document.hidden) void loadWireguard();
  });
}

/**
 * @param {number | undefined} handshake
 * @returns {string}
 */
function handshakeLabel(handshake) {
  const seconds = Number(handshake ?? 0);
  if (!seconds) return t('wg.never');

  const ago = Math.max(0, Math.floor(Date.now() / 1000 - seconds));
  if (ago < 60) return t('wg.secondsAgo', { n: ago });
  if (ago < 3600) return t('wg.minutesAgo', { n: Math.floor(ago / 60) });
  if (ago < 86400) return t('wg.hoursAgo', { n: Math.floor(ago / 3600) });
  return t('wg.overADay');
}

/**
 * @param {import('../lib/wireguard.js').WgPeer} peer
 * @returns {string}
 */
function peerName(peer) {
  return peer.description || t('wg.untitled');
}

/**
 * @returns {{ online: number, rx: number, tx: number }}
 */
function totals() {
  let online = 0;
  let rx = 0;
  let tx = 0;

  for (const peer of wgPeers.val) {
    if (peerOnline(peer)) online += 1;
    const runtime = peerRuntime(peer);
    rx += Number(runtime?.transfer_rx ?? 0);
    tx += Number(runtime?.transfer_tx ?? 0);
  }

  return { online, rx, tx };
}

/** @returns {HTMLElement} */
function summaryPanel() {
  const iface = wgInterface.val;
  if (!iface) return div();

  return section(
    { class: 'panel' },
    div({ class: 'panel-h' }, h2(t('wg.instanceTitle', { name: iface.name.toUpperCase() }))),
    div(
      { class: 'panel-b' },
      dl(
        { class: 'kv' },
        dt(t('wg.listenPort')),
        dd({ class: 'mono' }, iface.listenPort || '—'),
        dt(t('wg.publicKey')),
        dd({ class: 'mono wg-key' }, iface.publicKey || '—'),
        dt(t('wg.peers')),
        dd(() => {
          const stats = totals();
          return t('wg.peersOnline', { online: stats.online, total: wgPeers.val.length });
        }),
        dt(t('wg.transfer')),
        dd(() => {
          const stats = totals();
          return `${t('dashboard.rx')} ${formatBytes(stats.rx)} · ${t('dashboard.tx')} ${formatBytes(stats.tx)}`;
        }),
      ),
    ),
  );
}

/** @returns {HTMLElement[]} */
function peerRows() {
  if (!wgPeers.val.length) {
    return [tr(td({ colspan: 7 }, p({ class: 'muted' }, t('wg.noPeers'))))];
  }

  return wgPeers.val.map((peer) => {
    const runtime = peerRuntime(peer);
    const online = peerOnline(peer);
    const endpoint =
      runtime?.endpoint ||
      (peer.endpointHost
        ? `${peer.endpointHost}${peer.endpointPort ? `:${peer.endpointPort}` : ''}`
        : '—');

    return tr(
      td(b(peerName(peer))),
      td({ class: 'mono' }, peer.allowedIps.join(', ') || '—'),
      td({ class: 'mono' }, endpoint),
      td({ class: 'muted' }, handshakeLabel(runtime?.latest_handshake)),
      td({ class: 'mono' }, formatBytes(Number(runtime?.transfer_rx ?? 0))),
      td({ class: 'mono' }, formatBytes(Number(runtime?.transfer_tx ?? 0))),
      td(
        span(
          { class: `badge ${online ? 'ok' : 'off'}` },
          span({ class: 'dot' }),
          online ? t('wg.online') : t('wg.idle'),
        ),
      ),
    );
  });
}

/**
 * @param {import('../lib/wireguard.js').WgPeer} peer
 * @returns {HTMLElement | null}
 */
function peerConfigBlock(peer) {
  const config = peerConfig(peer, demoMode ? '192.0.2.1' : routerHost());
  if (!config) return null;

  let qr = null;
  try {
    const svg = uqr.renderSVG(config, {
      pixelSize: 4,
      whiteColor: '#ffffff',
      blackColor: '#000000',
    });
    const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml');
    qr = parsed.documentElement;
  } catch {
    qr = null;
  }

  return details(
    {
      class: 'wg-config',
      open: openConfigs.has(peer.key),
      ontoggle: (/** @type {Event} */ event) => {
        if (!(event.target instanceof HTMLDetailsElement)) return;
        if (event.target.open) openConfigs.add(peer.key);
        else openConfigs.delete(peer.key);
      },
    },
    summary(icon('lock', 14), t('wg.configFor', { name: peerName(peer) })),
    div(
      { class: 'wg-config-body' },
      pre({ class: 'wg-config-text' }, config),
      qr ? div({ class: 'wg-qr' }, qr, p({ class: 'muted' }, t('wg.qrHint'))) : null,
    ),
  );
}

/** @returns {HTMLElement} */
function pageContent() {
  if (!wgLoaded.val) {
    return wgError.val
      ? div({ class: 'alert', role: 'alert' }, icon('alert', 16), span(wgError.val))
      : section({ class: 'panel' }, div({ class: 'empty tall' }, div({ class: 'spinner' })));
  }

  const iface = wgInterface.val;

  if (!iface) {
    return section(
      { class: 'panel' },
      div(
        { class: 'empty tall' },
        icon('network', 26),
        p(t('wg.noInstances')),
        p({ class: 'muted' }, t('wg.noInstancesHint')),
      ),
    );
  }

  return div(
    () =>
      wgError.val
        ? div({ class: 'alert', role: 'alert' }, icon('alert', 16), span(wgError.val))
        : null,
    summaryPanel(),
    section(
      { class: 'panel' },
      div(
        { class: 'panel-h' },
        h2(t('wg.peers')),
        span({
          class: 'sub',
          'aria-label': t('wg.peers'),
        }, () =>
          wgPeers.val.length === 1
            ? t('wg.onePeer')
            : t('wg.peerCount', { count: wgPeers.val.length }),
        ),
      ),
      div(
        { class: 'table-wrap' },
        table(
          thead(
            tr(
              th(t('wg.peer')),
              th(t('wg.allowedIps')),
              th(t('wg.endpoint')),
              th(t('wg.handshake')),
              th(t('dashboard.rx')),
              th(t('dashboard.tx')),
              th(t('wg.state')),
            ),
          ),
          tbody(.../** @type {any} */ (peerRows())),
        ),
      ),
    ),
    section(
      { class: 'panel' },
      div(
        { class: 'panel-h' },
        h2(t('wg.config')),
        span({ class: 'sub' }, t('wg.configHint')),
      ),
      div(
        { class: 'panel-b wg-configs' },
        () => {
          const blocks = /** @type {HTMLElement[]} */ (
            wgPeers.val.map((peer) => peerConfigBlock(peer)).filter(Boolean)
          );
          return div(...blocks);
        },
      ),
    ),
  );
}

/** @returns {HTMLElement} */
export function wireguardPage() {
  subscribeHeartbeat();
  void loadWireguard();

  return div(
    { 'data-page': 'wireguard' },
    serviceHeader({
      service: WG,
      title: () => t(WG.title),
      sub: () => t('service.wireguard.description'),
      running: () => Boolean(wgInterface.val?.up),
      statusLabel: () => (wgInterface.val?.up ? t('common.up') : t('common.down')),
      meta: () =>
        wgInterface.val
          ? `${wgInterface.val.name.toUpperCase()} · ${wgInterface.val.addresses.join(', ')}`
          : '',
    }),
    () => pageContent(),
  );
}

/** @returns {HTMLElement} */
export function wireguardRoute() {
  return wireguardPage();
}

registerDiagnostics(
  '/wireguard',
  () => ({
    error: wgError.val,
    loaded: wgLoaded.val,
    interface: wgInterface.val,
    peers: wgPeers.val,
    runtime: wgRuntime.val,
  }),
  () => Boolean(wgError.val) || Boolean(wgInterface.val && !wgInterface.val.up),
);
