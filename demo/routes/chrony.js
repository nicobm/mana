// @ts-check

import van from '../vendor/van.js';
import { icon } from '../components/icons.js';
import { serviceHeader } from '../components/service-page.js';
import {
  chronyError,
  chronyLoaded,
  chronySources,
  chronyStatus,
  chronySystemNtp,
  loadChrony,
  refreshChronyStatus,
} from '../lib/chrony.js';
import { registerDiagnostics } from '../lib/diagnostics.js';
import { t } from '../lib/i18n.js';
import { route } from '../lib/router.js';
import { serviceById } from '../lib/services.js';

const { div, section, h2, p, span, b, table, thead, tbody, tr, th, td, dl, dt, dd } = van.tags;

const CHRONY = /** @type {import('../lib/services.js').Service} */ (serviceById('chrony'));

let heartbeat = false;

/** @returns {void} */
function subscribeHeartbeat() {
  if (heartbeat) return;
  heartbeat = true;

  document.addEventListener('mana:refresh', () => {
    if (route.val === '/chrony' && !document.hidden) void refreshChronyStatus();
  });
}

/** @returns {HTMLElement[]} */
function sourceRows() {
  if (!chronySources.val.length) {
    return [tr(td({ colspan: 6 }, p({ class: 'muted' }, t('chrony.noSources'))))];
  }

  return chronySources.val.map((source) =>
    tr(
      td(b({ class: 'mono' }, source.hostname)),
      td(t(`chrony.${source.type}`)),
      td(
        span(
          { class: `badge ${source.enabled ? 'ok' : 'off'}` },
          span({ class: 'dot' }),
          source.enabled ? t('common.active') : t('common.inactive'),
        ),
      ),
      td(source.iburst ? t('common.yes') : t('common.no')),
      td(source.nts ? t('common.yes') : t('common.no')),
      td(source.prefer ? t('common.yes') : t('common.no')),
    ),
  );
}

/** @returns {HTMLElement} */
function pageContent() {
  return div(
    () =>
      chronyError.val
        ? div(
            { class: 'alert', role: 'alert' },
            icon('alert', 16),
            span(t('chrony.error', { error: chronyError.val })),
          )
        : null,
    () =>
      !chronyLoaded.val
        ? section({ class: 'panel' }, div({ class: 'empty tall' }, div({ class: 'spinner' })))
        : div(
            section(
              { class: 'panel' },
              div({ class: 'panel-h' }, h2(t('chrony.summary'))),
              div(
                { class: 'panel-b' },
                dl(
                  { class: 'kv' },
                  dt(t('field.running')),
                  dd(() =>
                    chronyStatus.val.running ? t('ab.state.active') : t('ab.state.stopped'),
                  ),
                  dt(t('chrony.systemNtp')),
                  dd(() => (chronySystemNtp.val ? t('common.active') : t('common.inactive'))),
                  dt(t('chrony.nts')),
                  dd(() =>
                    String(chronySources.val.filter((source) => source.nts).length),
                  ),
                  dt(t('chrony.ntsServer')),
                  dd({ class: 'mono' }, () => {
                    const source = chronySources.val.find(
                      (item) => item.enabled && item.nts,
                    );
                    return source?.hostname || '—';
                  }),
                  dt(t('chrony.preferred')),
                  dd({ class: 'mono' }, () => {
                    const source =
                      chronySources.val.find((item) => item.enabled && item.prefer) ??
                      chronySources.val.find((item) => item.enabled);
                    return source?.hostname || '—';
                  }),
                  dt(t('chrony.enabledCount')),
                  dd(
                    () =>
                      `${chronySources.val.filter((source) => source.enabled).length} / ${chronySources.val.length}`,
                  ),
                ),
                p({ class: 'service-note' }, t('chrony.sysntpdNote')),
              ),
            ),
            section(
              { class: 'panel' },
              div(
                { class: 'panel-h' },
                h2(t('chrony.sources')),
                span({ class: 'sub' }, t('chrony.sourcesHint')),
              ),
              div(
                { class: 'table-wrap' },
                table(
                  { class: 'ab-table' },
                  thead(
                    tr(
                      th(t('chrony.hostname')),
                      th(t('chrony.type')),
                      th(t('field.enabled')),
                      th(t('chrony.iburst')),
                      th(t('chrony.nts')),
                      th(t('chrony.prefer')),
                    ),
                  ),
                  tbody(.../** @type {any} */ (sourceRows())),
                ),
              ),
            ),
          ),
  );
}

/** @returns {HTMLElement} */
export function chronyPage() {
  subscribeHeartbeat();
  void loadChrony();

  return div(
    { 'data-page': 'chrony' },
    serviceHeader({
      service: CHRONY,
      title: () => t(CHRONY.title),
      sub: () => t('chrony.subtitle'),
      running: () => chronyStatus.val.running,
      statusLabel: () =>
        chronyStatus.val.running ? t('common.active') : t('common.inactive'),
      version: () => chronyStatus.val.version,
      meta: () => t('chrony.sourceCount', { count: chronySources.val.length }),
    }),
    () => pageContent(),
  );
}

/** @returns {HTMLElement} */
export function chronyRoute() {
  return chronyPage();
}

registerDiagnostics(
  '/chrony',
  () => ({
    error: chronyError.val,
    loaded: chronyLoaded.val,
    status: chronyStatus.val,
    system_ntp: chronySystemNtp.val,
    sources: chronySources.val,
  }),
  () =>
    Boolean(chronyError.val) ||
    !chronyStatus.val.running ||
    !chronySources.val.length ||
    (chronyStatus.val.running && chronySystemNtp.val),
);
