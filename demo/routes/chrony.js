// @ts-check

import van from '../vendor/van.js';
import { icon } from '../components/icons.js';
import { serviceHeader, servicePage } from '../components/service-page.js';
import {
  chronyError,
  chronyHasChanges,
  chronyLoaded,
  chronyNts,
  chronySources,
  chronyStatus,
  chronySystemNtp,
  loadChrony, setSystemNtp,
  runChronyAction,
  saveChrony,
} from '../lib/chrony.js';
import { t } from '../lib/i18n.js';
import { route } from '../lib/router.js';
import { SERVICES, isInstalled, packagesError, packagesLoaded } from '../lib/services.js';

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
  input,
  select,
  option,
  button,
  label,
  form,
} = van.tags;

const CHRONY = /** @type {import('../lib/services.js').Service} */ (
  SERVICES.find((service) => service.id === 'chrony')
);

const saving = van.state(false);
const saved = van.state('');
const actionBusy = van.state(/** @type {string | null} */ (null));
const ntpBusy = van.state(false);
const errorMessage = van.state('');
/** @type {import('../vendor/van.js').State<string | null>} */
const editingKey = van.state(null);
const draftHostname = van.state('');
const draftType = van.state(/** @type {'server' | 'pool' | 'peer'} */ ('server'));
const draftIburst = van.state(true);
const draftNts = van.state(false);
const draftPrefer = van.state(false);
const addHost = van.state('');
const addIburst = van.state(true);
const addNts = van.state(true);

let heartbeat = false;

/** @returns {void} */
function subscribeHeartbeat() {
  if (heartbeat) return;
  heartbeat = true;

  document.addEventListener('mana:refresh', () => {
    if (route.val === '/chrony' && !document.hidden) {
      // Sources only need a reload after an external change; keep drafts safe.
      if (!editingKey.val && !chronyHasChanges()) void loadChrony();
    }
  });
}

/**
 * @param {'start' | 'stop' | 'restart'} action
 * @returns {Promise<void>}
 */
async function act(action) {
  if (actionBusy.val) return;

  actionBusy.val = action;
  errorMessage.val = '';

  try {
    await runChronyAction(action);
  } catch (error) {
    errorMessage.val = t('chrony.actionError', {
      error: error instanceof Error ? error.message : String(error),
    });
  } finally {
    actionBusy.val = null;
  }
}

/**
 * Add a server with the hostname, iburst and NTS that LuCI asks for.
 *
 * @param {Event} event
 * @returns {void}
 */
function addServer(event) {
  event.preventDefault();

  const hostname = addHost.val.trim();

  if (!hostname) {
    errorMessage.val = t('chrony.hostnameRequired');
    return;
  }

  if (
    chronySources.val.some(
      (source) => source.hostname.toLowerCase() === hostname.toLowerCase(),
    )
  ) {
    errorMessage.val = t('chrony.hostnameDuplicate');
    return;
  }

  chronySources.val = [
    ...chronySources.val,
    {
      key: '',
      type: 'server',
      hostname,
      enabled: true,
      iburst: addIburst.val,
      nts: addNts.val && chronyNts.val,
      prefer: false,
    },
  ];
  addHost.val = '';
  addIburst.val = true;
  addNts.val = true;
  errorMessage.val = '';
  saved.val = '';
}

/** @returns {HTMLElement} */
function addServerForm() {
  return form(
    { class: 'chrony-add-form', onsubmit: addServer },
    input({
      class: 'chrony-add-host',
      type: 'text',
      value: addHost,
      placeholder: 'time.cloudflare.com',
      'aria-label': t('chrony.hostname'),
      oninput: (/** @type {Event} */ event) => {
        if (event.target instanceof HTMLInputElement) {
          addHost.val = event.target.value;
        }
      },
    }),
    label(
      { class: 'check-label' },
      input({
        type: 'checkbox',
        class: 'check',
        checked: addIburst,
        onchange: (/** @type {Event} */ event) => {
          if (event.target instanceof HTMLInputElement) {
            addIburst.val = event.target.checked;
          }
        },
      }),
      t('chrony.iburst'),
    ),
    label(
      { class: 'check-label' },
      input({
        type: 'checkbox',
        class: 'check',
        checked: addNts,
        disabled: !chronyNts.val,
        onchange: (/** @type {Event} */ event) => {
          if (event.target instanceof HTMLInputElement) {
            addNts.val = event.target.checked;
          }
        },
      }),
      t('chrony.nts'),
    ),
    button(
      { class: 'btn primary', type: 'submit' },
      icon('plus', 15),
      t('chrony.addServer'),
    ),
  );
}

/**
 * @param {boolean} enabled
 * @returns {Promise<void>}
 */
async function toggleSystemNtp(enabled) {
  if (ntpBusy.val) return;

  ntpBusy.val = true;
  errorMessage.val = '';

  try {
    await setSystemNtp(enabled);
  } catch (error) {
    errorMessage.val = t('chrony.actionError', {
      error: error instanceof Error ? error.message : String(error),
    });
  } finally {
    ntpBusy.val = false;
  }
}

/**
 * @param {string} key
 * @returns {void}
 */
function startEdit(key) {
  const source = chronySources.val.find((item) => item.key === key);
  if (!source) return;

  editingKey.val = key;
  draftHostname.val = source.hostname;
  draftType.val = source.type;
  draftIburst.val = source.iburst;
  draftNts.val = source.nts;
  draftPrefer.val = source.prefer;
  saved.val = '';
}

/** @returns {void} */
function cancelEdit() {
  editingKey.val = null;
  saved.val = '';
}

/** @returns {boolean} */
function commitEdit() {
  const hostname = draftHostname.val.trim();

  if (!hostname) {
    errorMessage.val = t('chrony.hostnameRequired');
    return false;
  }

  if (
    chronySources.val.some(
      (source) =>
        source.key !== editingKey.val &&
        source.hostname.toLowerCase() === hostname.toLowerCase(),
    )
  ) {
    errorMessage.val = t('chrony.hostnameDuplicate');
    return false;
  }

  if (editingKey.val === 'new') {
    chronySources.val = [
      ...chronySources.val,
      {
        key: '',
        type: draftType.val,
        hostname,
        enabled: true,
        iburst: draftIburst.val,
        nts: draftNts.val,
        prefer: draftPrefer.val,
      },
    ];
  } else {
    chronySources.val = chronySources.val.map((source) =>
      source.key === editingKey.val
        ? {
            ...source,
            hostname,
            type: draftType.val,
            iburst: draftIburst.val,
            nts: draftNts.val,
            prefer: draftPrefer.val,
          }
        : source,
    );
  }

  errorMessage.val = '';
  saved.val = '';
  editingKey.val = null;
  return true;
}

/**
 * @param {string} key
 * @param {Partial<import('../lib/chrony.js').ChronySource>} patch
 * @returns {void}
 */
function patchSource(key, patch) {
  chronySources.val = chronySources.val.map((source) =>
    source.key === key ? { ...source, ...patch } : source,
  );
  saved.val = '';
}

/** @returns {HTMLElement} */
function sourceEditor() {
  const editing = editingKey.val;

  if (editing === null) return div();

  return section(
    { class: 'panel ab-editor' },
    div({ class: 'panel-h' }, h2(t('chrony.editTitle'))),
    div(
      { class: 'panel-b' },
      div(
        { class: 'form-row' },
        label({ class: 'lbl', for: 'chrony-host' }, t('chrony.hostname')),
        div(
          { class: 'ctl' },
          input({
            id: 'chrony-host',
            type: 'text',
            value: draftHostname,
            placeholder: 'time.cloudflare.com',
            oninput: (/** @type {Event} */ event) => {
              if (event.target instanceof HTMLInputElement) {
                draftHostname.val = event.target.value;
              }
            },
          }),
        ),
      ),
      div(
        { class: 'form-row' },
        label({ class: 'lbl', for: 'chrony-type' }, t('chrony.sourceType')),
        div(
          { class: 'ctl' },
          select(
            {
              id: 'chrony-type',
              onchange: (/** @type {Event} */ event) => {
                if (!(event.target instanceof HTMLSelectElement)) return;
                const value = event.target.value;
                draftType.val =
                  value === 'pool' || value === 'peer' ? value : 'server';
              },
            },
            option({ value: 'server', selected: draftType.val === 'server' }, t('chrony.server')),
            option({ value: 'pool', selected: draftType.val === 'pool' }, t('chrony.pool')),
            option({ value: 'peer', selected: draftType.val === 'peer' }, t('chrony.peer')),
          ),
        ),
      ),
      div(
        { class: 'form-row' },
        label({ class: 'lbl' }, t('chrony.options')),
        div(
          { class: 'ctl ab-checks' },
          label(
            { class: 'check-label' },
            input({
              type: 'checkbox',
              class: 'check',
              checked: draftIburst.val,
              onchange: (/** @type {Event} */ event) => {
                if (event.target instanceof HTMLInputElement) {
                  draftIburst.val = event.target.checked;
                }
              },
            }),
            t('chrony.iburst'),
          ),
          label(
            { class: 'check-label' },
            input({
              type: 'checkbox',
              class: 'check',
              checked: draftNts.val,
              disabled: !chronyNts.val,
              onchange: (/** @type {Event} */ event) => {
                if (event.target instanceof HTMLInputElement) {
                  draftNts.val = event.target.checked;
                }
              },
            }),
            t('chrony.nts'),
          ),
          label(
            { class: 'check-label' },
            input({
              type: 'checkbox',
              class: 'check',
              checked: draftPrefer.val,
              onchange: (/** @type {Event} */ event) => {
                if (event.target instanceof HTMLInputElement) {
                  draftPrefer.val = event.target.checked;
                }
              },
            }),
            t('chrony.prefer'),
          ),
        ),
      ),
      div(
        { class: 'form-actions' },
        button({ class: 'btn', type: 'button', onclick: cancelEdit }, t('common.cancel')),
        button(
          { class: 'btn primary', type: 'button', onclick: commitEdit },
          t('chrony.saveSource'),
        ),
      ),
    ),
  );
}

/** @returns {HTMLElement[]} */
function sourceRows() {
  if (!chronySources.val.length) {
    return [
      tr(td({ colspan: 7 }, p({ class: 'muted' }, t('chrony.noSources')))),
    ];
  }

  return chronySources.val.map((source) =>
    tr(
      td(
        { class: 'check-col' },
        input({
          class: 'check',
          type: 'checkbox',
          checked: source.enabled,
          'aria-label': t('chrony.enableSource', { host: source.hostname }),
          onchange: (/** @type {Event} */ event) => {
            if (event.target instanceof HTMLInputElement) {
              patchSource(source.key, { enabled: event.target.checked });
            }
          },
        }),
      ),
      td(
        div(
          { class: 'list-name' },
          b(source.hostname),
          small({ class: 'mono' }, t(`chrony.${source.type}`)),
        ),
      ),
      td(
        input({
          class: 'check',
          type: 'checkbox',
          checked: source.iburst,
          'aria-label': `${source.hostname} ${t('chrony.iburst')}`,
          onchange: (/** @type {Event} */ event) => {
            if (event.target instanceof HTMLInputElement) {
              patchSource(source.key, { iburst: event.target.checked });
            }
          },
        }),
      ),
      td(
        input({
          class: 'check',
          type: 'checkbox',
          checked: source.nts,
          disabled: source.type === 'peer' || !chronyNts.val,
          'aria-label': `${source.hostname} ${t('chrony.nts')}`,
          onchange: (/** @type {Event} */ event) => {
            if (event.target instanceof HTMLInputElement) {
              patchSource(source.key, { nts: event.target.checked });
            }
          },
        }),
      ),
      td(
        input({
          class: 'check',
          type: 'checkbox',
          checked: source.prefer,
          'aria-label': `${source.hostname} ${t('chrony.prefer')}`,
          onchange: (/** @type {Event} */ event) => {
            if (event.target instanceof HTMLInputElement) {
              patchSource(source.key, { prefer: event.target.checked });
            }
          },
        }),
      ),
      td(
        { class: 'actions-col' },
        div(
          { class: 'ab-row-actions' },
          button(
            {
              class: 'icon-btn',
              type: 'button',
              title: t('common.edit'),
              'aria-label': t('common.edit'),
              onclick: () => startEdit(source.key),
            },
            icon('edit', 15),
          ),
          button(
            {
              class: 'icon-btn danger',
              type: 'button',
              title: t('common.delete'),
              'aria-label': t('common.delete'),
              onclick: () => {
                chronySources.val = chronySources.val.filter(
                  (item) => item.key !== source.key,
                );
                saved.val = '';
              },
            },
            icon('trash', 15),
          ),
        ),
      ),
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
    const changed = await saveChrony();
    saved.val = changed ? t('chrony.saved') : t('chrony.noChanges');
  } catch (error) {
    errorMessage.val = t('chrony.saveError', {
      error: error instanceof Error ? error.message : String(error),
    });
  } finally {
    saving.val = false;
  }
}

/** @returns {HTMLElement} */
function pageContent() {
  chronySources.val.length;
  editingKey.val;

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
      errorMessage.val
        ? div({ class: 'alert', role: 'alert' }, icon('alert', 16), span(errorMessage.val))
        : null,
    () => (chronyLoaded.val ? sourceEditor() : null),
    section(
      { class: 'panel' },
      div(
        { class: 'panel-b' },
        div(
          { class: 'ab-status-line' },
          span(
            { class: () => `badge ${chronyNts.val ? 'ok' : 'off'}` },
            span({ class: 'dot' }),
            chronyNts.val ? t('chrony.ntsAvailable') : t('chrony.ntsMissing'),
          ),
          span(
            { class: 'ab-status-meta' },
            t('chrony.sourceCount', { count: chronySources.val.length }),
          ),
        ),
        p(
          { class: 'muted ab-hint chrony-note' },
          t('chrony.sysntpdNote'),
        ),
        label(
          { class: 'toggle-row' },
          input({
            type: 'checkbox',
            checked: chronySystemNtp,
            disabled: () => ntpBusy.val,
            onchange: (/** @type {Event} */ event) => {
              if (event.target instanceof HTMLInputElement) {
                void toggleSystemNtp(event.target.checked);
              }
            },
          }),
          span(t('chrony.systemNtp')),
        ),
      ),
    ),
    section(
      { class: 'panel' },
      div(
        { class: 'panel-h' },
        h2(t('chrony.sources')),
        span({ class: 'ab-count' }, t('chrony.sourcesHint')),
      ),
      addServerForm(),
      div(
        { class: 'table-wrap' },
        table(
          { class: 'ab-table' },
          thead(
            tr(
              th({ class: 'check-col' }, t('field.enabled')),
              th(t('chrony.hostname')),
              th(t('chrony.iburst')),
              th(t('chrony.nts')),
              th(t('chrony.prefer')),
              th({ class: 'actions-col' }),
            ),
          ),
          tbody(.../** @type {any} */ (sourceRows())),
        ),
      ),
    ),
    () =>
      chronyLoaded.val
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
                  disabled: () => saving.val || !chronyHasChanges(),
                  onclick: save,
                },
                icon('check', 16),
                () => (saving.val ? t('common.saving') : t('chrony.saveChanges')),
              ),
            ),
          )
        : null,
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
      actions: [
        {
          label: t('common.start'),
          icon: 'play',
          disabled: () => actionBusy.val !== null || chronyStatus.val.running,
          onclick: () => act('start'),
        },
        {
          label: t('common.stop'),
          icon: 'stop',
          disabled: () => actionBusy.val !== null || !chronyStatus.val.running,
          onclick: () => act('stop'),
        },
        {
          label: t('common.restart'),
          icon: 'refresh',
          disabled: () => actionBusy.val !== null,
          onclick: () => act('restart'),
        },
      ],
    }),
    () => pageContent(),
  );
}

/** @returns {HTMLElement} */
export function chronyRoute() {
  return div(() =>
    packagesLoaded.val && !packagesError.val && !isInstalled(CHRONY)
      ? servicePage(CHRONY)
      : chronyPage(),
  );
}
