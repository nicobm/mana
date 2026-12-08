// @ts-check

import van from '../vendor/van.js';
import { icon } from '../components/icons.js';
import { serviceHeader, servicePage } from '../components/service-page.js';
import {
  dohError,
  dohHasChanges,
  dohInstances,
  dohLoaded,
  dohProviders,
  dohStatus,
  loadDoh,
  refreshDohStatus,
  runDohAction,
  saveDoh,
} from '../lib/doh.js';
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

const DOH = /** @type {import('../lib/services.js').Service} */ (
  SERVICES.find((service) => service.id === 'dns')
);

const saving = van.state(false);
const saved = van.state('');
const errorMessage = van.state('');
const actionBusy = van.state(/** @type {string | null} */ (null));

let heartbeat = false;
/** @type {import('../vendor/van.js').State<string | null>} */
const editingKey = van.state(null);
const draftResolver = van.state('');
const draftBootstrap = van.state('');
const draftListenAddr = van.state('');
const draftListenPort = van.state('');
const draftProvider = van.state('');
const draftVariant = van.state('');

/**
 * @param {'start' | 'restart' | 'stop' | 'enable' | 'disable'} action
 * @returns {Promise<void>}
 */
async function act(action) {
  if (actionBusy.val) return;

  actionBusy.val = action;
  errorMessage.val = '';

  try {
    await runDohAction(action);
  } catch (error) {
    errorMessage.val = t('doh.actionError', {
      error: error instanceof Error ? error.message : String(error),
    });
  } finally {
    actionBusy.val = null;
  }
}

/**
 * @param {any} provider
 * @param {string} [variant]
 * @returns {string}
 */
function providerUrl(provider, variant = '') {
  if (!provider) return '';
  const fallback = provider.params?.option?.default ?? '';
  return String(provider.template).replace('{option}', variant || fallback);
}

/**
 * @param {string} resolver
 * @returns {{ provider: string, variant: string }}
 */
function matchProvider(resolver) {
  for (const provider of dohProviders.val) {
    const template = String(provider.template ?? '');
    const parts = template.split('{option}');

    if (parts.length === 1) {
      if (resolver === template) return { provider: template, variant: '' };
      continue;
    }

    const expression = new RegExp(
      `^${parts[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(.*)${parts[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`,
    );
    const match = resolver.match(expression);
    if (match) return { provider: template, variant: match[1] };
  }

  return { provider: '', variant: '' };
}

/** @returns {any} */
function selectedProvider() {
  return dohProviders.val.find(
    (provider) => String(provider.template) === draftProvider.val,
  );
}

/**
 * @param {string} template
 * @param {string} [variant]
 * @param {boolean} [fill]
 * @returns {void}
 */
function chooseProvider(template, variant = '', fill = false) {
  const provider = dohProviders.val.find(
    (item) => String(item.template) === template,
  );
  draftProvider.val = provider ? template : '';
  draftVariant.val = variant || provider?.params?.option?.default || '';

  if (fill && provider) {
    draftResolver.val = providerUrl(provider, draftVariant.val);
    draftBootstrap.val = String(provider.bootstrap_dns ?? '');
    const resolverInput = document.querySelector('#doh-resolver');
    const bootstrapInput = document.querySelector('#doh-bootstrap');
    if (resolverInput instanceof HTMLInputElement) resolverInput.value = draftResolver.val;
    if (bootstrapInput instanceof HTMLInputElement) bootstrapInput.value = draftBootstrap.val;
  }
}

/** @returns {void} */
function startAdd() {
  editingKey.val = 'new';
  draftResolver.val = '';
  draftBootstrap.val = '';
  draftListenAddr.val = '127.0.0.1';
  draftListenPort.val = '5053';
  draftProvider.val = '';
  draftVariant.val = '';
  saved.val = '';
}

/**
 * @param {string} key
 * @returns {void}
 */
function startEdit(key) {
  const instance = dohInstances.val.find((item) => item.key === key);
  if (!instance) return;

  editingKey.val = key;
  draftResolver.val = instance.resolver;
  draftBootstrap.val = instance.bootstrap;
  draftListenAddr.val = instance.listenAddr;
  draftListenPort.val = instance.listenPort;
  const matched = matchProvider(instance.resolver);
  draftProvider.val = matched.provider;
  draftVariant.val = matched.variant;
  saved.val = '';
}

/** @returns {void} */
function cancelEdit() {
  editingKey.val = null;
  saved.val = '';
}

/** @returns {boolean} */
function commitEdit() {
  const resolver = draftResolver.val.trim();

  if (!resolver) {
    errorMessage.val = t('doh.resolverRequired');
    return false;
  }

  if (
    dohInstances.val.some(
      (instance) =>
        instance.key !== editingKey.val &&
        instance.resolver.toLowerCase() === resolver.toLowerCase(),
    )
  ) {
    errorMessage.val = t('doh.resolverDuplicate');
    return false;
  }

  const instance = {
    key: editingKey.val === 'new' ? '' : String(editingKey.val),
    resolver,
    bootstrap: draftBootstrap.val.trim(),
    listenAddr: draftListenAddr.val.trim(),
    listenPort: draftListenPort.val.trim(),
  };

  if (editingKey.val === 'new') {
    dohInstances.val = [...dohInstances.val, instance];
  } else {
    dohInstances.val = dohInstances.val.map((item) =>
      item.key === editingKey.val ? instance : item,
    );
  }

  errorMessage.val = '';
  saved.val = '';
  editingKey.val = null;
  return true;
}

/** @returns {HTMLElement | null} */
function instanceEditor() {
  if (editingKey.val === null) return div();

  const isNew = editingKey.val === 'new';

  return section(
    { class: 'panel ab-editor' },
    div(
      { class: 'panel-h' },
      h2(isNew ? t('doh.addTitle') : t('doh.editTitle')),
    ),
    div(
      { class: 'panel-b' },
      div(
        { class: 'form-row' },
        label({ class: 'lbl', for: 'doh-provider' }, t('doh.provider')),
        div(
          { class: 'ctl' },
          select(
            {
              id: 'doh-provider',
              onchange: (/** @type {Event} */ event) => {
                if (event.target instanceof HTMLSelectElement) {
                  chooseProvider(event.target.value, '', true);
                }
              },
            },
            option({ value: '', selected: draftProvider.val === '' }, t('doh.custom')),
            dohProviders.val.map((provider) =>
              option(
                {
                  value: String(provider.template),
                  selected: draftProvider.val === String(provider.template),
                },
                String(provider.title ?? provider.template),
              ),
            ),
          ),
        ),
      ),
      () => {
        const provider = selectedProvider();
        const options = provider?.params?.option?.options;
        if (!Array.isArray(options) || !options.length) return null;

        return div(
          { class: 'form-row' },
          label({ class: 'lbl', for: 'doh-variant' }, t('doh.variant')),
          div(
            { class: 'ctl' },
            select(
              {
                id: 'doh-variant',
                onchange: (/** @type {Event} */ event) => {
                  if (!(event.target instanceof HTMLSelectElement)) return;
                  draftVariant.val = event.target.value;
                  draftResolver.val = providerUrl(provider, event.target.value);
                  const resolverInput = document.querySelector('#doh-resolver');
                  if (resolverInput instanceof HTMLInputElement) {
                    resolverInput.value = draftResolver.val;
                  }
                },
              },
              options.map((item) =>
                option(
                  { value: item.value, selected: draftVariant.val === item.value },
                  item.description ?? item.value,
                ),
              ),
            ),
          ),
        );
      },
      div(
        { class: 'form-row' },
        label({ class: 'lbl', for: 'doh-resolver' }, t('doh.resolver')),
        div(
          { class: 'ctl' },
          input({
            id: 'doh-resolver',
            type: 'url',
            value: draftResolver,
            placeholder: 'https://doh.example.net/dns-query',
            oninput: (/** @type {Event} */ event) => {
              if (event.target instanceof HTMLInputElement) {
                draftResolver.val = event.target.value;
              }
            },
          }),
        ),
      ),
      div(
        { class: 'form-row' },
        label({ class: 'lbl', for: 'doh-bootstrap' }, t('doh.bootstrap')),
        div(
          { class: 'ctl' },
          input({
            id: 'doh-bootstrap',
            type: 'text',
            value: draftBootstrap,
            placeholder: '192.0.2.1',
            oninput: (/** @type {Event} */ event) => {
              if (event.target instanceof HTMLInputElement) {
                draftBootstrap.val = event.target.value;
              }
            },
          }),
        ),
      ),
      div(
        { class: 'form-row' },
        label({ class: 'lbl', for: 'doh-listen-addr' }, t('doh.listenAddr')),
        div(
          { class: 'ctl' },
          input({
            id: 'doh-listen-addr',
            type: 'text',
            value: draftListenAddr,
            placeholder: '127.0.0.1',
            oninput: (/** @type {Event} */ event) => {
              if (event.target instanceof HTMLInputElement) {
                draftListenAddr.val = event.target.value;
              }
            },
          }),
        ),
      ),
      div(
        { class: 'form-row' },
        label({ class: 'lbl', for: 'doh-listen-port' }, t('doh.listenPort')),
        div(
          { class: 'ctl' },
          input({
            id: 'doh-listen-port',
            type: 'text',
            inputmode: 'numeric',
            value: draftListenPort,
            placeholder: '5053',
            oninput: (/** @type {Event} */ event) => {
              if (event.target instanceof HTMLInputElement) {
                draftListenPort.val = event.target.value;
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
          t('doh.saveInstance'),
        ),
      ),
    ),
  );
}

/** @returns {HTMLElement[]} */
function instanceRows() {
  if (!dohInstances.val.length) {
    return [tr(td({ colspan: 4 }, p({ class: 'muted' }, t('doh.empty'))))];
  }

  return dohInstances.val.map((instance) =>
    tr(
      td(
        div(
          { class: 'list-name' },
          b(instance.resolver),
          small({ class: 'mono' }, instance.bootstrap || t('doh.noBootstrap')),
        ),
      ),
      td({ class: 'mono' }, instance.listenAddr || '—'),
      td({ class: 'mono' }, instance.listenPort || '—'),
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
              onclick: () => startEdit(instance.key),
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
                dohInstances.val = dohInstances.val.filter(
                  (item) => item.key !== instance.key,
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
    const changed = await saveDoh();
    saved.val = changed ? t('doh.saved') : t('doh.noChanges');
  } catch (error) {
    errorMessage.val = t('doh.saveError', {
      error: error instanceof Error ? error.message : String(error),
    });
  } finally {
    saving.val = false;
  }
}

/** @returns {HTMLElement} */
function pageContent() {
  dohInstances.val.length;
  editingKey.val;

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
      errorMessage.val
        ? div({ class: 'alert', role: 'alert' }, icon('alert', 16), span(errorMessage.val))
        : null,
    () => (dohLoaded.val ? instanceEditor() : null),
    section(
      { class: 'panel' },
      div(
        { class: 'panel-h' },
        h2(t('doh.instances')),
        span({ class: 'ab-count' }, t('doh.instancesHint')),
        button(
          { class: 'btn small', type: 'button', onclick: startAdd },
          icon('plus', 14),
          t('doh.add'),
        ),
      ),
      div(
        { class: 'table-wrap' },
        table(
          { class: 'ab-table' },
          thead(
            tr(
              th(t('doh.instance')),
              th(t('doh.listenAddr')),
              th(t('doh.listenPort')),
              th({ class: 'actions-col' }),
            ),
          ),
          tbody(.../** @type {any} */ (instanceRows())),
        ),
      ),
      div(
        { class: 'panel-b ab-add-row' },
        button(
          { class: 'btn', type: 'button', onclick: startAdd },
          icon('plus', 15),
          t('doh.add'),
        ),
      ),
    ),
    () =>
      dohLoaded.val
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
                  disabled: () => saving.val || !dohHasChanges(),
                  onclick: save,
                },
                icon('check', 16),
                () => (saving.val ? t('common.saving') : t('doh.saveChanges')),
              ),
            ),
          )
        : null,
  );
}

/** @returns {HTMLElement} */
export function dohPage() {
  void loadDoh();

  if (!heartbeat) {
    heartbeat = true;
    document.addEventListener('mana:refresh', () => {
      if (route.val === '/dns' && !document.hidden && !editingKey.val) {
        void refreshDohStatus();
      }
    });
  }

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
      meta: () => {
        const status = dohStatus.val;
        if (!status?.force_dns_active) return '';
        return t('doh.forceDnsActive', {
          ports: Array.isArray(status.force_dns_ports)
            ? status.force_dns_ports.join(', ')
            : '',
        });
      },
      actions: [
        {
          label: t('doh.action.start'),
          icon: 'play',
          disabled: () => actionBusy.val !== null || Boolean(dohStatus.val?.running),
          onclick: () => act('start'),
        },
        {
          label: t('doh.action.stop'),
          icon: 'stop',
          disabled: () => actionBusy.val !== null || !dohStatus.val?.running,
          onclick: () => act('stop'),
        },
        {
          label: t('doh.action.restart'),
          icon: 'refresh',
          disabled: () => actionBusy.val !== null || !dohStatus.val?.running,
          onclick: () => act('restart'),
        },
      ],
    }),
    () => pageContent(),
  );
}

/** @returns {HTMLElement} */
export function dohRoute() {
  return div(() =>
    packagesLoaded.val && !packagesError.val && !isInstalled(DOH)
      ? servicePage(DOH)
      : dohPage(),
  );
}
