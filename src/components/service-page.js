import van from '../vendor/van.js';
import { demoMode } from '../lib/demo.js';
import { routerHost } from '../lib/host.js';
import { t } from '../lib/i18n.js';
import {
  installService,
  isInstalled,
  loadInstalledPackages,
  loadServiceConfig,
  packagesError,
  packagesLoaded,
  saveService,
  serviceError,
  uninstallService,
  summaryRows,
} from '../lib/services.js';
import { icon } from './icons.js';

const {
  div,
  section,
  h2,
  p,
  span,
  dl,
  dt,
  dd,
  form,
  label,
  input,
  select,
  option,
  button,
  a,
} = van.tags;

/**
 * @typedef {object} HeaderAction
 * @property {string | (() => string)} label
 * @property {string} [icon]
 * @property {'primary' | 'danger' | ''} [variant]
 * @property {() => boolean} [disabled]
 * @property {() => void} onclick
 *
 * @typedef {object} ServiceHeaderOptions
 * @property {import('../lib/services.js').Service} service
 * @property {string} [breadcrumb]
 * @property {() => string} [title]
 * @property {() => string} [sub]
 * @property {() => boolean} [running]
 * @property {() => string} [statusLabel]
 * @property {() => string} [version]
 * @property {() => string} [meta]
 * @property {HeaderAction[]} [actions]
 */

/**
 * @param {string} breadcrumb
 * @param {string} title
 * @param {string} sub
 * @returns {HTMLElement}
 */
function pageHead(breadcrumb, title, sub) {
  return div(
    { class: 'page-head' },
    div(
      div({ class: 'breadcrumb' }, breadcrumb),
      h2({ class: 'page-title' }, title),
      p({ class: 'page-sub' }, sub),
    ),
  );
}

/** @returns {HTMLElement} */
function loadingView() {
  return section(
    { class: 'panel' },
    div(
      { class: 'empty tall' },
      div({ class: 'spinner' }),
      p(t('service.readingPackages')),
    ),
  );
}

/** @returns {HTMLElement} */
function errorView() {
  return section(
    { class: 'panel' },
    div(
      { class: 'empty tall' },
      icon('alert', 26),
      p(() => t('service.errorPackages', { error: packagesError.val ?? '' })),
      button(
        { class: 'btn', type: 'button', onclick: () => loadInstalledPackages() },
        t('common.retry'),
      ),
    ),
  );
}

/**
 * Install/uninstall control shown in the service header.
 *
 * @param {import('../lib/services.js').Service} service
 * @returns {HTMLElement}
 */
function packageControl(service) {
  const confirming = van.state(false);
  const busy = van.state(false);
  const error = van.state('');
  const pkg = service.packageLabel ?? service.pkg;

  /** @returns {Promise<void>} */
  async function remove() {
    if (busy.val) return;

    confirming.val = false;
    busy.val = true;
    error.val = '';
    service.installError.val = '';

    try {
      await uninstallService(service);
    } catch (err) {
      error.val = err instanceof Error ? err.message : String(err);
    } finally {
      busy.val = false;
    }
  }

  return div(
    { class: 'service-pkg-control' },
    () =>
      !isInstalled(service)
        ? null
        : button(
            {
              class: 'btn small danger',
              type: 'button',
              disabled: () => busy.val,
              onclick: () => {
                confirming.val = true;
              },
            },
            icon('packages', 14),
            () => (busy.val ? t('common.uninstalling') : t('service.uninstallPackage')),
          ),
    () => {
      if (!isInstalled(service)) return null;
      const message = error.val || service.installError.val;
      return message ? span({ class: 'service-pkg-error' }, message) : null;
    },
    div(
      {
        class: 'changes-modal-scrim',
        style: () => (confirming.val ? '' : 'display:none'),
        onclick: () => {
          if (!busy.val) confirming.val = false;
        },
      },
      div(
        {
          class: 'changes-modal confirm-modal',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': t('service.uninstallTitle'),
          onclick: (/** @type {Event} */ event) => event.stopPropagation(),
        },
        div(
          { class: 'changes-modal-head' },
          h2(t('service.uninstallTitle')),
          button(
            {
              class: 'icon-btn',
              type: 'button',
              'aria-label': t('common.cancel'),
              disabled: () => busy.val,
              onclick: () => {
                confirming.val = false;
              },
            },
            icon('close', 16),
          ),
        ),
        div(
          { class: 'changes-modal-body' },
          p(t('service.uninstallConfirm', { pkg })),
        ),
        div(
          { class: 'changes-modal-foot' },
          button(
            {
              class: 'btn',
              type: 'button',
              disabled: () => busy.val,
              onclick: () => {
                confirming.val = false;
              },
            },
            t('common.cancel'),
          ),
          button(
            {
              class: 'btn danger',
              type: 'button',
              disabled: () => busy.val,
              onclick: remove,
            },
            () => (busy.val ? t('common.uninstalling') : t('service.uninstallPackage')),
          ),
        ),
      ),
    ),
  );
}

/**
 * Page head shared by every service page. Title, description, live status,
 * version and all service/package controls live here.
 *
 * @param {ServiceHeaderOptions} options
 * @returns {HTMLElement}
 */
export function serviceHeader(options) {
  const {
    service,
    breadcrumb = t('service.servicesBreadcrumb'),
    title,
    sub,
    running,
    statusLabel,
    version,
    meta,
    actions = [],
  } = options;

  return div(
    { class: 'page-head service-page-head' },
    div(
      { class: 'service-head-info' },
      div({ class: 'breadcrumb' }, breadcrumb),
      div(
        { class: 'service-head-title' },
        h2({ class: 'page-title' }, title ? () => title() : t(service.title)),
        running && statusLabel
          ? span(
              { class: () => `badge ${running() ? 'ok' : 'off'}` },
              span({ class: 'dot' }),
              () => statusLabel(),
            )
          : null,
      ),
      p({ class: 'page-sub' }, sub ? () => sub() : t(service.description)),
      version || meta
        ? div(
            { class: 'service-head-meta' },
            version
              ? span(
                  { class: 'mono' },
                  () => {
                    const value = version();
                    return value ? t('common.version', { version: value }) : '';
                  },
                )
              : null,
            meta ? span(() => meta()) : null,
          )
        : null,
    ),
    div(
      { class: 'service-head-actions' },
      actions.map((action) =>
        button(
          {
            class: () => `btn small${action.variant ? ` ${action.variant}` : ''}`,
            type: 'button',
            disabled: action.disabled,
            onclick: action.onclick,
          },
          action.icon ? icon(/** @type {any} */ (action.icon), 14) : null,
          typeof action.label === 'function' ? () => action.label() : action.label,
        ),
      ),
      () =>
        packagesLoaded.val && !packagesError.val ? packageControl(service) : null,
    ),
  );
}

/**
 * @param {import('../lib/services.js').Service} service
 * @returns {HTMLElement}
 */
function missingView(service) {
  const pkg = service.packageLabel ?? service.pkg;

  return section(
    { class: 'panel' },
    div(
      { class: 'service-missing' },
      div({ class: 'service-icon' }, icon(/** @type {any} */ (service.icon), 30)),
      h2(t('service.packageNotInstalled', { pkg })),
      p(t(service.missingText ?? 'service.missing.generic', { pkg })),
      () =>
        service.installError.val
          ? div(
              { class: 'alert', role: 'alert' },
              icon('alert', 16),
              span(() => service.installError.val),
            )
          : null,
      button(
        {
          class: 'btn primary install-big',
          type: 'button',
          disabled: () => service.installing.val,
          onclick: () => installService(service),
        },
        icon('packages', 20),
        () => (service.installing.val ? t('common.installing') : t('common.installShort')),
      ),
    ),
  );
}

/**
 * @param {import('../lib/services.js').Service} service
 * @param {import('../vendor/van.js').State<import('../lib/services.js').ServiceValues>} draft
 * @param {import('../vendor/van.js').State<boolean>} saving
 * @param {import('../vendor/van.js').State<string>} formError
 * @param {(event: Event) => Promise<void>} save
 * @param {() => void} cancel
 * @returns {HTMLElement}
 */
function editForm(service, draft, saving, formError, save, cancel) {
  return form(
    { class: 'service-form', onsubmit: save },
    demoMode || service.id === 'ddns' || service.id === 'wireguard'
      ? null
      : div(
          { class: 'alert', role: 'alert' },
          icon('alert', 16),
          span(t('common.previewUci')),
        ),
    service.fields.map((field) =>
      div(
        { class: 'form-row' },
        label({ class: 'lbl', for: `f-${service.id}-${field.key}` }, t(field.label)),
        div(
          { class: 'ctl' },
          field.type === 'text' || field.type === 'password'
            ? input({
                id: `f-${service.id}-${field.key}`,
                type: field.type,
                value: String(draft.val[field.key] ?? ''),
                placeholder: field.placeholder ? t(field.placeholder) : '',
                oninput: (/** @type {Event} */ event) => {
                  if (!(event.target instanceof HTMLInputElement)) return;
                  draft.val = { ...draft.val, [field.key]: event.target.value };
                },
              })
            : field.type === 'select'
              ? select(
                  {
                    id: `f-${service.id}-${field.key}`,
                    onchange: (/** @type {Event} */ event) => {
                      if (!(event.target instanceof HTMLSelectElement)) return;
                      draft.val = { ...draft.val, [field.key]: event.target.value };
                    },
                  },
                  (field.options ?? []).map((item) =>
                    option(
                      {
                        value: item.value,
                        selected: draft.val[field.key] === item.value,
                      },
                      t(item.label),
                    ),
                  ),
                )
              : label(
                  { class: 'toggle' },
                  input({
                    type: 'checkbox',
                    checked: draft.val[field.key] === true,
                    onchange: (/** @type {Event} */ event) => {
                      if (!(event.target instanceof HTMLInputElement)) return;
                      draft.val = { ...draft.val, [field.key]: event.target.checked };
                    },
                  }),
                  span({ class: 'track' }),
                  span({ class: 'knob' }),
                ),
        ),
      ),
    ),
    () =>
      formError.val
        ? div(
            { class: 'alert', role: 'alert' },
            icon('alert', 16),
            span(() => formError.val),
          )
        : null,
    div(
      { class: 'form-actions' },
      button({ class: 'btn', type: 'button', onclick: cancel }, t('common.cancel')),
      button(
        { class: 'btn primary', type: 'submit', disabled: () => saving.val || !demoMode },
        () => (saving.val ? t('common.saving') : t('common.save')),
      ),
    ),
  );
}

/**
 * @param {import('../lib/services.js').Service} service
 * @returns {HTMLElement}
 */
function installedView(service) {
  const editing = van.state(false);
  const draft = van.state({ ...service.values.val });
  const saving = van.state(false);
  const formError = van.state('');
  const saved = van.state('');

  /**
   * @param {Event} event
   * @returns {Promise<void>}
   */
  async function save(event) {
    event.preventDefault();

    if (saving.val) return;

    saving.val = true;
    formError.val = '';
    saved.val = '';

    try {
      await saveService(service, draft.val);
      editing.val = false;
      saved.val = t('service.staged');
    } catch (error) {
      formError.val = error instanceof Error ? error.message : String(error);
    } finally {
      saving.val = false;
    }
  }

  /** @returns {void} */
  function openEdit() {
    draft.val = { ...service.values.val };
    formError.val = '';
    saved.val = '';
    editing.val = true;
  }

  return section(
    { class: 'panel' },
    div(
      { class: 'panel-b' },
      () =>
        editing.val
          ? editForm(service, draft, saving, formError, save, () => {
              editing.val = false;
              formError.val = '';
            })
          : div(
              () =>
                dl(
                  { class: 'kv' },
                  ...summaryRows(service).flatMap((row) => [dt(row.label), dd(row.value)]),
                ),
              () =>
                saved.val ? div({ class: 'service-saved' }, icon('check', 15), span(saved)) : null,
              service.id === 'ssh'
                ? p({ class: 'service-note' }, t('service.sshNote'))
                : service.id === 'wireguard'
                  ? p({ class: 'service-note' }, t('service.wireguardNote'))
                  : null,
              div(
                { class: 'service-actions' },
                button(
                  { class: 'btn primary', type: 'button', onclick: openEdit },
                  t('service.config'),
                ),
                service.id === 'ssh'
                  ? a(
                      {
                        class: 'btn',
                        target: '_blank',
                        rel: 'noopener noreferrer',
                        href: () =>
                          `http://${
                            service.values.val.bind === 'wg'
                              ? '10.8.0.1'
                              : routerHost()
                          }:${service.values.val.port}`,
                      },
                      icon('external', 15),
                      t('service.openTerminal'),
                    )
                  : null,
              ),
            ),
    ),
  );
}

/**
 * @param {import('../lib/services.js').Service} service
 * @returns {HTMLElement}
 */
export function servicePage(service) {
  const breadcrumb =
    service.id === 'ssh' ? t('service.systemBreadcrumb') : t('service.servicesBreadcrumb');

  void loadServiceConfig(service);

  return div(
    serviceHeader({
      service,
      breadcrumb,
      running: () =>
        packagesLoaded.val && isInstalled(service) && service.values.val.enabled !== false,
      statusLabel: () => {
        if (!packagesLoaded.val) return t('common.loading');
        if (!isInstalled(service)) return t('service.notInstalledShort');
        return service.values.val.enabled === false
          ? t('common.inactive')
          : t('common.active');
      },
    }),
    () =>
      serviceError.val
        ? div(
            { class: 'alert', role: 'alert' },
            icon('alert', 16),
            span(serviceError.val),
          )
        : null,
    () => {
      if (!packagesLoaded.val) return loadingView();
      if (packagesError.val) return errorView();
      return isInstalled(service) ? installedView(service) : missingView(service);
    },
  );
}

/**
 * @param {string} title
 * @returns {HTMLElement}
 */
export function placeholderPage(title) {
  return div(
    pageHead('', title, t('common.notMigrated')),
    section(
      { class: 'panel' },
      div(
        { class: 'empty tall' },
        icon('system', 26),
        p(t('common.useClassic')),
        a(
          { class: 'btn', href: '/cgi-bin/luci/' },
          t('common.openInClassic', { title }),
          icon('external', 15),
        ),
      ),
    ),
  );
}
