// @ts-check

import van from '../vendor/van.js';
import { icon } from '../components/icons.js';
import { serviceHeader, servicePage } from '../components/service-page.js';
import {
  adblockAllowed,
  adblockBlocked,
  adblockError,
  adblockHasChanges,
  adblockLists,
  adblockLoaded,
  adblockSettings,
  adblockStatus,
  loadAdblock,
  refreshAdblockStatus,
  runAdblockAction,
  saveAdblock,
} from '../lib/adblock.js';
import { demoMode } from '../lib/demo.js';
import { formatBytes } from '../lib/format.js';
import { lang, t } from '../lib/i18n.js';
import { route } from '../lib/router.js';
import { SERVICES, isInstalled, packagesError, packagesLoaded } from '../lib/services.js';

const {
  div,
  section,
  h2,
  h3,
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
  input,
  select,
  option,
  button,
  label,
} = van.tags;

const ADBLOCK = /** @type {import('../lib/services.js').Service} */ (
  SERVICES.find((service) => service.id === 'adblock')
);

const tab = van.state(/** @type {'lists' | 'settings'} */ ('lists'));
const saving = van.state(false);
const saved = van.state('');
const errorMessage = van.state('');
const actionBusy = van.state(/** @type {string | null} */ (null));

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

/**
 * @param {string} state
 * @param {boolean} running
 * @returns {string}
 */
function stateLabel(state, running) {
  switch (state) {
    case 'statusStarting':
      return t('ab.state.starting');
    case 'statusProcessing':
      return t('ab.state.processing');
    case 'statusRestarting':
      return t('ab.state.restarting');
    case 'statusForceReloading':
      return t('ab.state.reloading');
    case 'statusDownloading':
      return t('ab.state.downloading');
    case 'statusFail':
      return t('ab.state.failed');
    case 'statusStopped':
      return t('ab.state.stopped');
    case 'statusSuccess':
      return t('ab.state.active');
    default:
      return running ? t('ab.state.active') : t('ab.state.stopped');
  }
}

/**
 * @param {'start' | 'stop' | 'restart' | 'reload' | 'dl' | 'pause' | 'enable' | 'disable'} action
 * @returns {Promise<void>}
 */
async function runAction(action) {
  if (actionBusy.val) return;

  actionBusy.val = action;
  errorMessage.val = '';

  try {
    await runAdblockAction(action);
  } catch (error) {
    errorMessage.val = t('ab.actionError', {
      error: error instanceof Error ? error.message : String(error),
    });
  } finally {
    actionBusy.val = null;
  }
}

/** @returns {HTMLElement} */
function tabsNav() {
  return div(
    { class: 'tabs', role: 'tablist' },
    (
      /** @type {{ id: 'lists' | 'settings', label: string }[]} */ ([
        { id: 'lists', label: t('ab.tabLists') },
        { id: 'settings', label: t('ab.tabSettings') },
      ])
    ).map((item) =>
      button(
        {
          class: () => `tab${tab.val === item.id ? ' active' : ''}`,
          type: 'button',
          role: 'tab',
          'aria-selected': () => (tab.val === item.id ? 'true' : 'false'),
          onclick: () => {
            tab.val = item.id;
            saved.val = '';
          },
        },
        item.label,
      ),
    ),
  );
}

/** @returns {HTMLElement[]} */
function listRows() {
  if (!adblockLists.val.length) {
    return [tr(td({ colspan: 4 }, p({ class: 'muted' }, t('ab.noLists'))))];
  }

  return adblockLists.val.map((list) =>
    tr(
      td(
        { class: 'check-col' },
        input({
          class: 'check',
          type: 'checkbox',
          checked: list.enabled,
          'aria-label': t('ab.enableList', { name: list.name }),
          onchange: (/** @type {Event} */ event) => {
            if (!(event.target instanceof HTMLInputElement)) return;
            const enabled = event.target.checked;
            adblockLists.val = adblockLists.val.map((item) =>
              item.key === list.key && item.url === list.url
                ? { ...item, enabled }
                : item,
            );
            saved.val = '';
          },
        }),
      ),
      td(
        div(
          { class: 'list-name' },
          b(list.name),
          small({ class: 'mono list-url' }, list.url),
        ),
      ),
      td(
        span(
          {
            class: `ab-action ${list.action === 'allow' ? 'allow' : 'block'}`,
          },
          list.action === 'allow' ? t('ab.allow') : t('ab.block'),
        ),
      ),
      td({ class: 'ab-size' }, list.size ? formatBytes(list.size) : '—'),
    ),
  );
}

/** @returns {HTMLElement} */
function listsPanel() {
  return div(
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
              th({ class: 'check-col' }, t('ab.fieldEnabled')),
              th(t('ab.colList')),
              th(t('ab.colAction')),
              th(t('ab.colSize')),
            ),
          ),
          tbody(.../** @type {any} */ (listRows())),
        ),
      ),
    ),
  );
}

/** @returns {HTMLElement} */
function settingsPanel() {
  return section(
    { class: 'panel' },
    div({ class: 'panel-h' }, h2(t('ab.settingsTitle'))),
    div(
      { class: 'panel-b' },
      div(
        { class: 'form-row' },
        label({ class: 'lbl' }, t('ab.forceDns')),
        div(
          { class: 'ctl' },
          label(
            { class: 'toggle' },
            input({
              type: 'checkbox',
              checked: adblockSettings.val.forceDns === '1',
              onchange: (/** @type {Event} */ event) => {
                if (!(event.target instanceof HTMLInputElement)) return;
                adblockSettings.val = {
                  ...adblockSettings.val,
                  forceDns: event.target.checked ? '1' : '0',
                };
                saved.val = '';
              },
            }),
            span({ class: 'track' }),
            span({ class: 'knob' }),
          ),
        ),
      ),
      p({ class: 'service-note' }, t('ab.forceDnsHint')),
    ),
  );
}

/** @returns {Promise<void>} */
async function save() {
  if (saving.val) return;

  saving.val = true;
  saved.val = '';
  errorMessage.val = '';

  try {
    const changed = await saveAdblock();
    saved.val = changed ? t('ab.saved') : t('ab.noChanges');
  } catch (error) {
    errorMessage.val = t('ab.saveError', {
      error: error instanceof Error ? error.message : String(error),
    });
  } finally {
    saving.val = false;
  }
}

/** @returns {HTMLElement} */
function pageContent() {
  // Re-render the table when the local list model changes.
  adblockLists.val.length;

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
      errorMessage.val
        ? div(
            { class: 'alert', role: 'alert' },
            icon('alert', 16),
            span(errorMessage.val),
          )
        : null,
    () => (adblockLoaded.val ? tabsNav() : null),
    () =>
      !adblockLoaded.val
        ? section({ class: 'panel' }, div({ class: 'empty tall' }, div({ class: 'spinner' })))
        : tab.val === 'lists'
          ? listsPanel()
          : settingsPanel(),
    () =>
      adblockLoaded.val
        ? div(
            { class: 'ab-footer' },
            () =>
              saved.val
                ? div({ class: 'service-saved' }, icon('check', 15), span(saved.val))
                : null,
            div(
              { class: 'service-actions' },
              button(
                {
                  class: 'btn primary',
                  type: 'button',
                  disabled: () => saving.val || !adblockHasChanges(),
                  onclick: save,
                },
                icon('check', 16),
                () => (saving.val ? t('common.saving') : t('ab.saveChanges')),
              ),
            ),
          )
        : null,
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
      statusLabel: () => {
        const status = adblockStatus.val;
        return status ? stateLabel(status.state, status.running) : t('ab.state.unknown');
      },
      version: () => adblockStatus.val?.version ?? '',
      meta: () => {
        const status = adblockStatus.val;
        return status?.entries
          ? t('ab.blockedCount', { count: formatCount(status.entries) })
          : '';
      },
      actions: [
        {
          label: t('ab.action.start'),
          icon: 'play',
          disabled: () => actionBusy.val !== null || (adblockStatus.val?.running ?? false),
          onclick: () => runAction('start'),
        },
        {
          label: t('ab.action.stop'),
          icon: 'stop',
          disabled: () => actionBusy.val !== null || !(adblockStatus.val?.running ?? false),
          onclick: () => runAction('stop'),
        },
        {
          label: t('common.restart'),
          icon: 'refresh',
          disabled: () => actionBusy.val !== null || !(adblockStatus.val?.running ?? false),
          onclick: () => runAction('restart'),
        },
        {
          label: t('ab.action.redownload'),
          icon: 'refresh',
          disabled: () => actionBusy.val !== null || !(adblockStatus.val?.running ?? false),
          onclick: () => runAction('dl'),
        },
      ],
    }),
    () => pageContent(),
  );
}

/** @returns {HTMLElement} */
export function adblockRoute() {
  return div(() =>
    packagesLoaded.val && !packagesError.val && !isInstalled(ADBLOCK)
      ? servicePage(ADBLOCK)
      : adblockPage(),
  );
}
