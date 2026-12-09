// @ts-check

import van from '../vendor/van.js';
import { icon } from '../components/icons.js';
import { serviceHeader } from '../components/service-page.js';
import {
  ddnsError,
  ddnsLoaded,
  ddnsServices,
  ddnsState,
  ddnsStatus,
  loadDdns,
  refreshDdnsStatus,
} from '../lib/ddns.js';
import { registerDiagnostics } from '../lib/diagnostics.js';
import { t } from '../lib/i18n.js';
import { route } from '../lib/router.js';
import { serviceById } from '../lib/services.js';

const { div, section, h2, p, span, b, small, table, thead, tbody, tr, th, td } = van.tags;

const DDNS = /** @type {import('../lib/services.js').Service} */ (serviceById('ddns'));

let heartbeat = false;

/** @returns {void} */
function subscribeHeartbeat() {
  if (heartbeat) return;
  heartbeat = true;

  document.addEventListener('mana:refresh', () => {
    if (route.val === '/ddns' && !document.hidden) void refreshDdnsStatus();
  });
}

/** @returns {HTMLElement[]} */
function serviceRows() {
  if (!ddnsServices.val.length) {
    return [tr(td({ colspan: 7 }, p({ class: 'muted' }, t('ddns.empty'))))];
  }

  return ddnsServices.val.map((service) => {
    const status = ddnsStatus.val[service.key];
    const running = Boolean(status?.pid);
    const stateClass = running ? 'ok' : service.enabled ? 'off' : 'neutral';
    const stateLabel = running
      ? t('ddns.runningPid', { pid: status?.pid ?? 0 })
      : service.enabled
        ? t('ddns.notRunning')
        : t('common.inactive');
    const flags = [
      service.useHttps ? 'HTTPS' : '',
      service.useIpv6 ? 'IPv6' : '',
    ].filter(Boolean);
    const source = service.ipNetwork || service.iface || service.ipSource || '—';
    const interval = [service.checkInterval, service.checkUnit]
      .filter(Boolean)
      .join(' ') || '—';
    const force = [service.forceInterval, service.forceUnit]
      .filter(Boolean)
      .join(' ');

    return tr(
      td(
        div(
          { class: 'list-name' },
          b(service.lookupHost || service.key),
          small({ class: 'mono' }, flags.join(' · ') || service.serviceName),
        ),
      ),
      td(
        div(
          { class: 'list-name' },
          b({ class: 'mono' }, status?.ip || t('ddns.noData')),
          small({ class: 'mono' }, service.domain || '—'),
        ),
      ),
      td(
        div(
          { class: 'list-name' },
          b({ class: 'mono' }, source),
          small({ class: 'mono' }, service.ipSource || ''),
        ),
      ),
      td(
        div(
          { class: 'list-name' },
          b({ class: 'mono' }, interval),
          small({ class: 'mono' }, force ? `force ${force}` : ''),
        ),
      ),
      td(
        span(
          { class: `badge ${stateClass}` },
          span({ class: 'dot' }),
          stateLabel,
        ),
      ),
      td(
        span(
          { class: `badge ${service.enabled ? 'ok' : 'off'}` },
          span({ class: 'dot' }),
          service.enabled ? t('common.active') : t('common.inactive'),
        ),
      ),
      td(
        div(
          { class: 'ddns-updates' },
          small(t('ddns.lastUpdate', { date: status?.lastUpdate || t('ddns.never') })),
          small(t('ddns.nextCheck', { date: status?.nextCheck || '—' })),
          small(t('ddns.nextUpdate', { date: status?.nextUpdate || '—' })),
        ),
      ),
    );
  });
}

/** @returns {HTMLElement} */
function pageContent() {
  return div(
    () =>
      ddnsError.val
        ? div(
            { class: 'alert', role: 'alert' },
            icon('alert', 16),
            span(t('ddns.error', { error: ddnsError.val })),
          )
        : null,
    () =>
      !ddnsLoaded.val
        ? section({ class: 'panel' }, div({ class: 'empty tall' }, div({ class: 'spinner' })))
        : section(
            { class: 'panel' },
            div(
              { class: 'panel-h' },
              h2(t('ddns.services')),
              span(
                { class: 'sub' },
                () =>
                  ddnsServices.val.length === 1
                    ? t('ddns.oneService')
                    : t('ddns.manyServices', { count: ddnsServices.val.length }),
              ),
            ),
            div(
              { class: 'table-wrap' },
              table(
                { class: 'ab-table ddns-table' },
                thead(
                  tr(
                    th(t('ddns.colName')),
                    th(t('ddns.colHost')),
                    th(t('ddns.colSource')),
                    th(t('ddns.colInterval')),
                    th(t('ddns.colStatus')),
                    th(t('field.enabled')),
                    th(t('ddns.colUpdates')),
                  ),
                ),
                tbody(.../** @type {any} */ (serviceRows())),
              ),
            ),
          ),
  );
}

/** @returns {HTMLElement} */
export function ddnsPage() {
  subscribeHeartbeat();
  void loadDdns();

  return div(
    { 'data-page': 'ddns' },
    serviceHeader({
      service: DDNS,
      title: () => t(DDNS.title),
      sub: () => t('service.ddns.description'),
      running: () => ddnsState.val._enabled === true,
      statusLabel: () =>
        ddnsState.val._enabled ? t('common.active') : t('common.inactive'),
      version: () => ddnsState.val._version ?? '',
      meta: () =>
        ddnsState.val._services_list
          ? t('ddns.listUpdated', { date: ddnsState.val._services_list })
          : '',
    }),
    () => pageContent(),
  );
}

/** @returns {HTMLElement} */
export function ddnsRoute() {
  return ddnsPage();
}

registerDiagnostics(
  '/ddns',
  () => ({
    error: ddnsError.val,
    loaded: ddnsLoaded.val,
    services: ddnsServices.val,
    status: ddnsStatus.val,
    state: ddnsState.val,
  }),
  () =>
    Boolean(ddnsError.val) ||
    ddnsServices.val.some(
      (service) => service.enabled && !ddnsStatus.val[service.key]?.pid,
    ),
);
