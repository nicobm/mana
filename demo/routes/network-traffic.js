// @ts-check

import van from '../vendor/van.js';
import { icon } from '../components/icons.js';
import { pageHeader } from '../components/service-page.js';
import { registerDiagnostics } from '../lib/diagnostics.js';
import { formatBytes } from '../lib/format.js';
import { t } from '../lib/i18n.js';
import { route } from '../lib/router.js';
import { call } from '../lib/rpc.js';

const {
  div,
  section,
  h2,
  p,
  span,
  small,
  table,
  thead,
  tbody,
  tr,
  th,
  td,
} = van.tags;

const MAX_CONNECTIONS = 100;

const connections = van.state(/** @type {any[]} */ ([]));
const loading = van.state(false);
const loaded = van.state(false);
const error = van.state('');

let heartbeat = false;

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

/** @returns {number} */
function totalBytes() {
  return connections.val.reduce(
    (total, item) => total + Number(item?.bytes ?? 0),
    0,
  );
}

/** @returns {Promise<void>} */
async function load() {
  if (loading.val) return;

  loading.val = true;
  error.val = '';

  try {
    const reply = await call('luci', 'getConntrackList');
    connections.val = conntrackRows(reply);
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
    if (route.val === '/network/traffic' && !document.hidden) void load();
  });
}

/** @returns {HTMLElement} */
function summary() {
  return div(
    { class: 'tiles' },
    section(
      { class: 'tile' },
      div({ class: 'tile-k' }, icon('network', 15), t('traffic.flows')),
      div({ class: 'tile-v' }, () => connections.val.length),
      div({ class: 'tile-sub' }, t('traffic.flowsSub')),
    ),
    section(
      { class: 'tile' },
      div({ class: 'tile-k' }, icon('arrow-down', 15), t('traffic.tracked')),
      div({ class: 'tile-v mono' }, () => formatBytes(totalBytes())),
      div({ class: 'tile-sub' }, t('traffic.trackedSub')),
    ),
  );
}

/** @returns {HTMLElement} */
function connectionsPanel() {
  return section(
    { class: 'panel' },
    div(
      { class: 'panel-h' },
      h2(t('traffic.title')),
      span({ class: 'sub' }, t('traffic.top', { count: MAX_CONNECTIONS })),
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
        : div(summary(), connectionsPanel()),
  );
}

/** @returns {HTMLElement} */
export function trafficPage() {
  start();

  return div(
    { 'data-page': 'traffic' },
    pageHeader({
      breadcrumb: t('nav.network'),
      title: () => t('traffic.title'),
      sub: () => t('traffic.subtitle'),
    }),
    () => pageContent(),
  );
}

registerDiagnostics(
  '/network/traffic',
  () => ({
    loading: loading.val,
    connections: connections.val,
  }),
  () => Boolean(error.val),
);
