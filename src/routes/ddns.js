// @ts-check

import van from '../vendor/van.js';
import { icon } from '../components/icons.js';
import { serviceHeader, servicePage } from '../components/service-page.js';
import {
  ddnsError,
  ddnsHasChanges,
  ddnsLoaded,
  ddnsServices,
  ddnsState,
  ddnsProviders,
  ddnsStatus,
  loadDdns,
  refreshDdnsStatus,
  runDdnsAction,
  saveDdns,
  setDdnsEnabled,
} from '../lib/ddns.js';
import { demoMode } from '../lib/demo.js';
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
} = van.tags;

const DDNS = /** @type {import('../lib/services.js').Service} */ (
  SERVICES.find((service) => service.id === 'ddns')
);

const DEFAULT_PROVIDER = demoMode ? 'ddnsservice.org' : 'duckdns.org';

const FALLBACK_PROVIDERS = [
  'duckdns.org',
  'no-ip.com',
  'cloudflare.com',
  'dynv6.com',
  'freedns.afraid.org',
];

const saving = van.state(false);
const saved = van.state('');
const errorMessage = van.state('');
const actionBusy = van.state(/** @type {string | null} */ (null));

/** @type {import('../vendor/van.js').State<string | null>} */
const editingKey = van.state(null);
const draftName = van.state('');
const draftProvider = van.state(DEFAULT_PROVIDER);
const draftLookup = van.state('');
const draftDomain = van.state('');
const draftUsername = van.state('');
const draftPassword = van.state('');

let heartbeat = false;

/** @returns {void} */
function subscribeHeartbeat() {
  if (heartbeat) return;
  heartbeat = true;

  document.addEventListener('mana:refresh', () => {
    if (route.val === '/ddns' && !document.hidden) {
      if (!editingKey.val && !ddnsHasChanges()) void refreshDdnsStatus();
    }
  });
}

/**
 * @param {'start' | 'stop' | 'restart'} action
 * @param {string} [section]
 * @returns {Promise<void>}
 */
async function act(action, section) {
  if (actionBusy.val) return;

  actionBusy.val = section ? `${action}:${section}` : action;
  errorMessage.val = '';

  try {
    await runDdnsAction(action, section);
  } catch (error) {
    errorMessage.val = t('ddns.actionError', {
      error: error instanceof Error ? error.message : String(error),
    });
  } finally {
    actionBusy.val = null;
  }
}

/**
 * @param {boolean} enabled
 * @returns {Promise<void>}
 */
async function toggleGlobal(enabled) {
  if (actionBusy.val) return;

  actionBusy.val = enabled ? 'start' : 'stop';
  errorMessage.val = '';

  try {
    await setDdnsEnabled(enabled);
  } catch (error) {
    errorMessage.val = t('ddns.actionError', {
      error: error instanceof Error ? error.message : String(error),
    });
  } finally {
    actionBusy.val = null;
  }
}

/** @returns {string} */
function nextServiceName() {
  const used = new Set(ddnsServices.val.map((service) => service.name || service.key));

  if (!used.has('myddns')) return 'myddns';

  let index = 2;
  while (used.has(`myddns${index}`)) index += 1;
  return `myddns${index}`;
}

/** @returns {void} */
function startAdd() {
  editingKey.val = 'new';
  draftName.val = nextServiceName();
  draftProvider.val = DEFAULT_PROVIDER;
  draftLookup.val = '';
  draftDomain.val = '';
  draftUsername.val = '';
  draftPassword.val = '';
  saved.val = '';
}

/**
 * @param {string} key
 * @returns {void}
 */
function startEdit(key) {
  const service = ddnsServices.val.find((item) => item.key === key);
  if (!service) return;

  editingKey.val = key;
  draftName.val = service.key;
  draftProvider.val = service.serviceName;
  draftLookup.val = service.lookupHost;
  draftDomain.val = service.domain;
  draftUsername.val = service.username;
  draftPassword.val = service.password;
  saved.val = '';
}

/** @returns {void} */
function cancelEdit() {
  editingKey.val = null;
  saved.val = '';
}

/** @returns {boolean} */
function commitEdit() {
  const name = draftName.val.trim();
  const lookupHost = draftLookup.val.trim();
  const isNew = editingKey.val === 'new';

  if (isNew && !/^[A-Za-z0-9_]+$/.test(name)) {
    errorMessage.val = t('ddns.nameInvalid');
    return false;
  }

  if (
    isNew &&
    ddnsServices.val.some(
      (service) => service.key === name || service.name === name,
    )
  ) {
    errorMessage.val = t('ddns.nameDuplicate');
    return false;
  }

  if (!lookupHost) {
    errorMessage.val = t('ddns.hostRequired');
    return false;
  }

  if (
    ddnsServices.val.some(
      (service) =>
        service.key !== editingKey.val &&
        service.lookupHost.toLowerCase() === lookupHost.toLowerCase(),
    )
  ) {
    errorMessage.val = t('ddns.hostDuplicate');
    return false;
  }

  if (isNew) {
    ddnsServices.val = [
      ...ddnsServices.val,
      {
        key: '',
        name,
        serviceName: draftProvider.val,
        lookupHost,
        domain: draftDomain.val.trim(),
        username: draftUsername.val.trim(),
        password: draftPassword.val,
        enabled: true,
        useHttps: true,
        useIpv6: false,
        ipSource: 'network',
        ipNetwork: 'wan',
        iface: 'wan',
        checkInterval: '10',
        checkUnit: 'minutes',
        forceInterval: '72',
        forceUnit: 'hours',
      },
    ];
  } else {
    ddnsServices.val = ddnsServices.val.map((service) =>
      service.key === editingKey.val
        ? {
            ...service,
            serviceName: draftProvider.val,
            lookupHost,
            domain: draftDomain.val.trim(),
            username: draftUsername.val.trim(),
            password: draftPassword.val,
            useHttps: true,
          }
        : service,
    );
  }

  errorMessage.val = '';
  saved.val = '';
  editingKey.val = null;
  return true;
}

/** @returns {HTMLElement | null} */
function serviceEditor() {
  if (editingKey.val === null) return div();

  const isNew = editingKey.val === 'new';
  const providers = [
    ...new Set([...ddnsProviders.val, ...FALLBACK_PROVIDERS, draftProvider.val]),
  ].sort((left, right) => left.localeCompare(right));

  return section(
    { class: 'panel ab-editor' },
    div(
      { class: 'panel-h' },
      h2(isNew ? t('ddns.addTitle') : t('ddns.editTitle')),
    ),
    div(
      { class: 'panel-b' },
      div(
        { class: 'form-row' },
        label({ class: 'lbl', for: 'ddns-provider' }, t('ddns.serviceProvider')),
        div(
          { class: 'ctl' },
          select(
            {
              id: 'ddns-provider',
              onchange: (/** @type {Event} */ event) => {
                if (event.target instanceof HTMLSelectElement) {
                  draftProvider.val = event.target.value;
                }
              },
            },
            providers.map((provider) =>
              option(
                { value: provider, selected: draftProvider.val === provider },
                provider,
              ),
            ),
          ),
        ),
      ),
      div(
        { class: 'form-row' },
        label({ class: 'lbl', for: 'ddns-lookup' }, t('ddns.lookupHost')),
        div(
          { class: 'ctl' },
          input({
            id: 'ddns-lookup',
            type: 'text',
            value: draftLookup,
            placeholder: 'subdomain.ddnsservice.org',
            oninput: (/** @type {Event} */ event) => {
              if (event.target instanceof HTMLInputElement) {
                draftLookup.val = event.target.value;
              }
            },
          }),
        ),
      ),
      div(
        { class: 'form-row' },
        label({ class: 'lbl', for: 'ddns-domain' }, t('ddns.domainLabel')),
        div(
          { class: 'ctl' },
          input({
            id: 'ddns-domain',
            type: 'text',
            value: draftDomain,
            placeholder: 'subdomain',
            oninput: (/** @type {Event} */ event) => {
              if (event.target instanceof HTMLInputElement) {
                draftDomain.val = event.target.value;
              }
            },
          }),
        ),
      ),
      div(
        { class: 'form-row' },
        label({ class: 'lbl', for: 'ddns-user' }, t('ddns.usernameLabel')),
        div(
          { class: 'ctl' },
          input({
            id: 'ddns-user',
            type: 'text',
            value: draftUsername,
            placeholder: 'subdomain.ddnsservice.org',
            oninput: (/** @type {Event} */ event) => {
              if (event.target instanceof HTMLInputElement) {
                draftUsername.val = event.target.value;
              }
            },
          }),
        ),
      ),
      div(
        { class: 'form-row' },
        label({ class: 'lbl', for: 'ddns-password' }, t('ddns.passwordLabel')),
        div(
          { class: 'ctl' },
          input({
            id: 'ddns-password',
            type: 'password',
            value: draftPassword,
            placeholder: t('placeholder.token'),
            oninput: (/** @type {Event} */ event) => {
              if (event.target instanceof HTMLInputElement) {
                draftPassword.val = event.target.value;
              }
            },
          }),
        ),
      ),
      div(
        { class: 'form-actions' },
        button({ class: 'btn', type: 'button', onclick: cancelEdit }, t('common.cancel')),
        button(
          { class: 'btn primary', type: 'button', onclick: commitEdit },
          t('ddns.saveSource'),
        ),
      ),
    ),
  );
}

/** @returns {HTMLElement[]} */
function serviceRows() {
  if (!ddnsServices.val.length) {
    return [tr(td({ colspan: 5 }, p({ class: 'muted' }, t('ddns.empty'))))];
  }

  return ddnsServices.val.map((service) => {
    const status = ddnsStatus.val[service.key];
    const running = Boolean(status?.pid);

    return tr(
      td(
        div(
          { class: 'list-name' },
          b(service.key || service.name),
          small({ class: 'mono' }, service.serviceName),
        ),
      ),
      td(
        div(
          { class: 'list-name' },
          b(service.lookupHost || '—'),
          small({ class: 'mono' }, status?.ip || t('ddns.noData')),
          div(
            { class: 'ddns-updates' },
            small(t('ddns.lastUpdate', { date: status?.lastUpdate || t('ddns.never') })),
            small(t('ddns.nextCheck', { date: status?.nextCheck || '—' })),
            small(t('ddns.nextUpdate', { date: status?.nextUpdate || '—' })),
          ),
        ),
      ),
      td(
        span(
          { class: `badge ${running ? 'ok' : 'off'}` },
          span({ class: 'dot' }),
          running
            ? t('ddns.runningPid', { pid: status?.pid ?? 0 })
            : t('ddns.notRunning'),
        ),
      ),
      td(
        label(
          { class: 'toggle' },
          input({
            type: 'checkbox',
            checked: service.enabled,
            'aria-label': t('ddns.enableService', { name: service.key || service.name }),
            onchange: (/** @type {Event} */ event) => {
              if (!(event.target instanceof HTMLInputElement)) return;
              const enabled = event.target.checked;
              ddnsServices.val = ddnsServices.val.map((item) =>
                item.key === service.key ? { ...item, enabled } : item,
              );
              saved.val = '';
            },
          }),
          span({ class: 'track' }),
          span({ class: 'knob' }),
        ),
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
              onclick: () => startEdit(service.key),
            },
            icon('edit', 15),
          ),
          button(
            {
              class: 'icon-btn',
              type: 'button',
              title: t('ddns.reload'),
              'aria-label': t('ddns.reload'),
              disabled: () => actionBusy.val !== null || !service.enabled,
              onclick: () => act('restart', service.key),
            },
            icon('refresh', 15),
          ),
          button(
            {
              class: 'icon-btn',
              type: 'button',
              title: t('ddns.stop'),
              'aria-label': t('ddns.stop'),
              disabled: () => actionBusy.val !== null || !running,
              onclick: () => act('stop', service.key),
            },
            icon('stop', 15),
          ),
          button(
            {
              class: 'icon-btn danger',
              type: 'button',
              title: t('common.delete'),
              'aria-label': t('common.delete'),
              onclick: () => {
                ddnsServices.val = ddnsServices.val.filter(
                  (item) => item.key !== service.key,
                );
                saved.val = '';
              },
            },
            icon('trash', 15),
          ),
        ),
      ),
    );
  });
}

/** @returns {Promise<void>} */
async function save() {
  if (saving.val) return;

  saving.val = true;
  saved.val = '';
  errorMessage.val = '';

  try {
    const changed = await saveDdns();
    saved.val = changed ? t('ddns.saved') : t('ddns.noChanges');
  } catch (error) {
    errorMessage.val = t('ddns.saveError', {
      error: error instanceof Error ? error.message : String(error),
    });
  } finally {
    saving.val = false;
  }
}

/** @returns {HTMLElement} */
function pageContent() {
  ddnsServices.val.length;
  editingKey.val;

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
      errorMessage.val
        ? div({ class: 'alert', role: 'alert' }, icon('alert', 16), span(errorMessage.val))
        : null,
    () => (ddnsLoaded.val ? serviceEditor() : null),
    section(
      { class: 'panel' },
      div(
        { class: 'panel-h' },
        h2(t('ddns.services')),
      ),
      div(
        { class: 'table-wrap' },
        table(
          { class: 'ab-table ddns-table' },
          thead(
            tr(
              th(t('ddns.colName')),
              th(t('ddns.colHost')),
              th(t('ddns.colStatus')),
              th(t('field.enabled')),
              th({ class: 'actions-col' }),
            ),
          ),
          tbody(.../** @type {any} */ (serviceRows())),
        ),
      ),
      div(
        { class: 'panel-b ab-add-row' },
        button(
          { class: 'btn', type: 'button', onclick: startAdd },
          icon('plus', 15),
          t('ddns.add'),
        ),
      ),
    ),
    () =>
      ddnsLoaded.val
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
                  disabled: () => saving.val || !ddnsHasChanges(),
                  onclick: save,
                },
                icon('check', 16),
                () => (saving.val ? t('common.saving') : t('ddns.saveChanges')),
              ),
            ),
          )
        : null,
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
      actions: [
        {
          label: t('common.start'),
          icon: 'play',
          disabled: () => actionBusy.val !== null || ddnsState.val._enabled === true,
          onclick: () => toggleGlobal(true),
        },
        {
          label: t('common.stop'),
          icon: 'stop',
          disabled: () => actionBusy.val !== null || ddnsState.val._enabled !== true,
          onclick: () => toggleGlobal(false),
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
export function ddnsRoute() {
  return div(() =>
    packagesLoaded.val && !packagesError.val && !isInstalled(DDNS)
      ? servicePage(DDNS)
      : ddnsPage(),
  );
}
