// @ts-check

import van from '../vendor/van.js';
import { icon } from '../components/icons.js';
import { serviceHeader } from '../components/service-page.js';
import {
  dohError,
  dohInstances,
  dohLoaded,
  dohProviderName,
  dohSettings,
  dohStatus,
  loadDoh,
  refreshDohStatus,
} from '../lib/doh.js';
import { registerDiagnostics } from '../lib/diagnostics.js';
import { t } from '../lib/i18n.js';
import { route } from '../lib/router.js';
import { serviceById } from '../lib/services.js';

const { div, section, h2, p, span, b, small, table, thead, tbody, tr, th, td, dl, dt, dd } = van.tags;

const DOH = /** @type {import('../lib/services.js').Service} */ (serviceById('dns'));

let heartbeat = false;

/** @returns {void} */
function subscribeHeartbeat() {
  if (heartbeat) return;
  heartbeat = true;

  document.addEventListener('mana:refresh', () => {
    if (route.val === '/dns' && !document.hidden) void refreshDohStatus();
  });
}

/** @returns {HTMLElement[]} */
function instanceRows() {
  if (!dohInstances.val.length) {
    return [tr(td({ colspan: 5 }, p({ class: 'muted' }, t('doh.empty'))))];
  }

  return dohInstances.val.map((instance) => {
    const provider = dohProviderName(instance.resolver) || t('doh.custom');
    return tr(
      td(
        div(
          { class: 'list-name' },
          b({ class: 'mono' }, instance.resolver),
          small(provider),
        ),
      ),
      td({ class: 'mono' }, instance.bootstrap || t('doh.noBootstrap')),
      td({ class: 'mono' }, instance.listenAddr || '—'),
      td({ class: 'mono' }, instance.listenPort || '—'),
      td(
        span(
          { class: `badge ${instance.enabled ? 'ok' : 'off'}` },
          span({ class: 'dot' }),
          instance.enabled ? t('common.active') : t('common.inactive'),
        ),
      ),
      td(
        span(
          { class: `badge ${dohStatus.val?.running ? 'ok' : 'off'}` },
          span({ class: 'dot' }),
          dohStatus.val?.running ? t('doh.status.active') : t('doh.status.stopped'),
        ),
      ),
    );
  });
}

/** @returns {HTMLElement} */
function pageContent() {
  return div(
    () =>
      dohError.val
        ? div(
            { class: 'alert', role: 'alert' },
            icon('alert', 16),
            span(t('doh.error', { error: dohError.val })),
          )
        : null,
    () =>
      !dohLoaded.val
        ? section({ class: 'panel' }, div({ class: 'empty tall' }, div({ class: 'spinner' })))
        : div(
            section(
              { class: 'panel' },
              div({ class: 'panel-h' }, h2(t('doh.options'))),
              div(
                { class: 'panel-b' },
                dl(
                  { class: 'kv' },
                  dt(t('doh.forceDns')),
                  dd(() => (dohSettings.val.forceDns ? t('common.yes') : t('common.no'))),
                  dt(t('doh.canaryIcloud')),
                  dd(() => (dohSettings.val.canaryIcloud ? t('common.yes') : t('common.no'))),
                  dt(t('doh.canaryMozilla')),
                  dd(() => (dohSettings.val.canaryMozilla ? t('common.yes') : t('common.no'))),
                  dt(t('doh.forceDnsPorts')),
                  dd(() =>
                    dohStatus.val?.force_dns_active
                      ? t('doh.forceDnsActive', {
                          ports: Array.isArray(dohStatus.val?.force_dns_ports)
                            ? dohStatus.val.force_dns_ports.join(', ')
                            : '',
                        })
                      : '—',
                  ),
                  dt(t('doh.instances')),
                  dd(() => String(dohInstances.val.length)),
                  dt(t('doh.enabledCount')),
                  dd(
                    () =>
                      `${dohInstances.val.filter((instance) => instance.enabled).length} / ${dohInstances.val.length}`,
                  ),
                ),
              ),
            ),
            section(
              { class: 'panel' },
              div(
                { class: 'panel-h' },
                h2(t('doh.instances')),
                span({ class: 'sub' }, t('doh.instancesHint')),
              ),
              div(
                { class: 'table-wrap' },
                table(
                  thead(
                    tr(
                      th(t('doh.instance')),
                      th(t('doh.bootstrap')),
                      th(t('doh.listenAddr')),
                      th(t('doh.listenPort')),
                      th(t('field.enabled')),
                      th(t('dashboard.state')),
                    ),
                  ),
                  tbody(.../** @type {any} */ (instanceRows())),
                ),
              ),
            ),
          ),
  );
}

/** @returns {HTMLElement} */
export function dohPage() {
  subscribeHeartbeat();
  void loadDoh();

  return div(
    { 'data-page': 'doh' },
    serviceHeader({
      service: DOH,
      title: () => t(DOH.title),
      sub: () => t('service.dns.description'),
      running: () => Boolean(dohStatus.val?.running),
      statusLabel: () =>
        dohStatus.val?.running ? t('doh.status.active') : t('doh.status.stopped'),
      version: () => dohStatus.val?.version ?? '',
      meta: () => `${t('doh.instances')}: ${dohInstances.val.length}`,
    }),
    () => pageContent(),
  );
}

/** @returns {HTMLElement} */
export function dohRoute() {
  return dohPage();
}

registerDiagnostics(
  '/dns',
  () => ({
    error: dohError.val,
    loaded: dohLoaded.val,
    settings: dohSettings.val,
    instances: dohInstances.val,
    status: dohStatus.val,
  }),
  () =>
    Boolean(dohError.val) ||
    (!dohLoaded.val && !dohInstances.val.length) ||
    (Boolean(dohStatus.val?.enabled) && !dohStatus.val?.running),
);
