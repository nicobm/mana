// @ts-check

import van from '../vendor/van.js';
import { icon } from '../components/icons.js';
import { serviceHeader } from '../components/service-page.js';
import {
  adblockAllowed,
  adblockBlocked,
  adblockError,
  adblockLists,
  adblockLoaded,
  adblockSettings,
  adblockStatus,
  loadAdblock,
  refreshAdblockStatus,
} from '../lib/adblock.js';
import { registerDiagnostics } from '../lib/diagnostics.js';
import { formatBytes } from '../lib/format.js';
import { lang, t } from '../lib/i18n.js';
import { route } from '../lib/router.js';
import { serviceById } from '../lib/services.js';

const { div, section, h2, p, span, b, small, table, thead, tbody, tr, th, td, dl, dt, dd, code } =
  van.tags;

const ADBLOCK = /** @type {import('../lib/services.js').Service} */ (serviceById('adblock'));

let heartbeat = false;

/** @returns {void} */
function subscribeHeartbeat() {
  if (heartbeat) return;
  heartbeat = true;

  document.addEventListener('mana:refresh', () => {
    if (route.val === '/adblock' && !document.hidden) void refreshAdblockStatus();
  });
}

/**
 * @param {number} value
 * @returns {string}
 */
function formatCount(value) {
  return new Intl.NumberFormat(lang.val === 'es' ? 'es-AR' : 'en-US').format(value);
}

/** @returns {HTMLElement[]} */
function listRows() {
  if (!adblockLists.val.length) {
    return [tr(td({ colspan: 3 }, p({ class: 'muted' }, t('ab.noLists'))))];
  }

  return adblockLists.val.map((list) =>
    tr(
      td(
        div(
          { class: 'list-name' },
          b(list.name),
          small({ class: 'mono list-url' }, list.url),
        ),
      ),
      td(
        span(
          { class: `badge ${list.enabled ? 'ok' : 'off'}` },
          span({ class: 'dot' }),
          list.enabled ? t('common.active') : t('common.inactive'),
        ),
      ),
      td({ class: 'ab-size' }, list.size ? formatBytes(list.size) : '—'),
    ),
  );
}

/**
 * @param {string} title
 * @param {string[]} domains
 * @param {string} empty
 * @returns {HTMLElement}
 */
function domainPanel(title, domains, empty) {
  return section(
    { class: 'panel' },
    div({ class: 'panel-h' }, h2(title), span({ class: 'sub' }, String(domains.length))),
    div(
      { class: 'panel-b' },
      domains.length
        ? div(
            { class: 'domain-list' },
            domains.map((domain) => code({ class: 'domain-chip' }, domain)),
          )
        : p({ class: 'muted' }, empty),
    ),
  );
}

/** @returns {HTMLElement} */
function pageContent() {
  return div(
    () =>
      adblockError.val
        ? div(
            { class: 'alert', role: 'alert' },
            icon('alert', 16),
            span(t('ab.error', { error: adblockError.val })),
          )
        : null,
    () =>
      !adblockLoaded.val
        ? section({ class: 'panel' }, div({ class: 'empty tall' }, div({ class: 'spinner' })))
        : div(
            section(
              { class: 'panel' },
              div({ class: 'panel-h' }, h2(t('ab.summary'))),
              div(
                { class: 'panel-b' },
                dl(
                  { class: 'kv' },
                  dt(t('field.enabled')),
                  dd(() => (adblockSettings.val.enabled ? t('common.yes') : t('common.no'))),
                  dt(t('dashboard.state')),
                  dd(() =>
                    adblockStatus.val?.running ? t('ab.state.active') : t('ab.state.stopped'),
                  ),
                  dt(t('ab.entries')),
                  dd(() => (adblockStatus.val?.entries ? formatCount(adblockStatus.val.entries) : '—')),
                  dt(t('ab.activeLists')),
                  dd(
                    () =>
                      `${adblockLists.val.filter((list) => list.enabled).length} / ${adblockLists.val.length}`,
                  ),
                  dt(t('ab.customBlocked')),
                  dd(() => String(adblockBlocked.val.length)),
                  dt(t('ab.customAllowed')),
                  dd(() => String(adblockAllowed.val.length)),
                  dt(t('ab.forceDns')),
                  dd(() =>
                    adblockSettings.val.forceDns === '1' ? t('common.yes') : t('common.no'),
                  ),
                  dt(t('ab.forceDnsPorts')),
                  dd(() =>
                    adblockStatus.val?.forceDnsActive &&
                    adblockStatus.val.forceDnsPorts?.length
                      ? adblockStatus.val.forceDnsPorts.join(', ')
                      : '—',
                  ),
                  dt(t('ab.dnsBackend')),
                  dd({ class: 'mono' }, () => adblockSettings.val.dns || '—'),
                ),
              ),
            ),
            section(
              { class: 'panel' },
              div(
                { class: 'panel-h' },
                h2(t('ab.listsTitle')),
                () => {
                  const total = adblockLists.val.length;
                  const enabled = adblockLists.val.filter((list) => list.enabled).length;
                  return span({ class: 'ab-count' }, t('ab.listsCount', { enabled, total }));
                },
              ),
              div(
                { class: 'table-wrap' },
                table(
                  { class: 'ab-table' },
                  thead(
                    tr(
                      th(t('ab.colList')),
                      th(t('field.enabled')),
                      th(t('ab.colSize')),
                    ),
                  ),
                  tbody(.../** @type {any} */ (listRows())),
                ),
              ),
            ),
            div(
              { class: 'split-grid' },
              domainPanel(t('ab.allowedDomains'), adblockAllowed.val, t('ab.noAllowed')),
              domainPanel(t('ab.blockedDomains'), adblockBlocked.val, t('ab.noBlocked')),
            ),
          ),
  );
}

/** @returns {HTMLElement} */
export function adblockPage() {
  subscribeHeartbeat();
  void loadAdblock();

  return div(
    { 'data-page': 'adblock' },
    serviceHeader({
      service: ADBLOCK,
      title: () => t(ADBLOCK.title),
      sub: () => t(ADBLOCK.description),
      running: () => adblockStatus.val?.running ?? false,
      statusLabel: () =>
        adblockStatus.val?.running ? t('ab.state.active') : t('ab.state.stopped'),
      version: () => adblockStatus.val?.version ?? '',
    }),
    () => pageContent(),
  );
}

/** @returns {HTMLElement} */
export function adblockRoute() {
  return adblockPage();
}

registerDiagnostics(
  '/adblock',
  () => ({
    error: adblockError.val,
    loaded: adblockLoaded.val,
    settings: adblockSettings.val,
    lists: adblockLists.val,
    status: adblockStatus.val,
    allowed: adblockAllowed.val,
    blocked: adblockBlocked.val,
  }),
  () =>
    Boolean(adblockError.val) ||
    (adblockSettings.val.enabled && !adblockStatus.val?.running) ||
    (adblockSettings.val.enabled &&
      adblockLists.val.length > 0 &&
      !adblockLists.val.some((list) => list.enabled)),
);
