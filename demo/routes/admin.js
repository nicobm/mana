// @ts-check

import van from '../vendor/van.js';
import { icon } from '../components/icons.js';
import { getSession, verifyPassword } from '../lib/auth.js';
import { demoMode } from '../lib/demo.js';
import { t } from '../lib/i18n.js';
import { call } from '../lib/rpc.js';

const { div, section, h2, p, span, form, label, input, button } = van.tags;

const current = van.state('');
const next = van.state('');
const confirmation = van.state('');
const busy = van.state(false);
const error = van.state('');
const message = van.state('');

/**
 * @param {Event} event
 * @returns {Promise<void>}
 */
async function apply(event) {
  event.preventDefault();

  if (busy.val) return;

  error.val = '';
  message.val = '';

  if (!current.val || !next.val || !confirmation.val) {
    error.val = t('admin.required');
    return;
  }

  if (next.val !== confirmation.val) {
    error.val = t('admin.mismatch');
    return;
  }

  if (next.val === current.val) {
    error.val = t('admin.samePassword');
    return;
  }

  busy.val = true;

  try {
    if (demoMode) {
      await new Promise((resolve) => setTimeout(resolve, 600));
      message.val = t('admin.demoChanged');
    } else {
      const session = await getSession();
      const username = session?.username ?? 'root';

      const valid = await verifyPassword(username, current.val);
      if (!valid) {
        error.val = t('admin.currentInvalid');
        return;
      }

      const reply = await call('luci', 'setPassword', {
        username,
        password: next.val,
        oldpassword: current.val,
        rpcd: false,
      });

      if (!reply || reply.result !== 1) {
        throw new Error(t('admin.rejected'));
      }

      message.val = t('admin.changed');
    }

    current.val = '';
    next.val = '';
    confirmation.val = '';
  } catch (err) {
    error.val = t('admin.changeError', {
      error: err instanceof Error ? err.message : String(err),
    });
  } finally {
    busy.val = false;
  }
}

/** @returns {HTMLElement} */
export function adminPage() {
  return div(
    { 'data-page': 'admin' },
    div(
      { class: 'page-head' },
      div(
        div({ class: 'breadcrumb' }, t('nav.system')),
        h2({ class: 'page-title' }, t('admin.title')),
        p({ class: 'page-sub' }, t('admin.subtitle')),
      ),
    ),
    section(
      { class: 'panel' },
      div({ class: 'panel-h' }, h2(t('admin.passwordTitle'))),
      form(
        { class: 'panel-b', onsubmit: apply },
        div(
          { class: 'form-row' },
          label({ class: 'lbl', for: 'admin-current' }, t('admin.currentPassword')),
          div(
            { class: 'ctl' },
            input({
              id: 'admin-current',
              type: 'password',
              value: current,
              autocomplete: 'current-password',
              oninput: (/** @type {Event} */ event) => {
                if (event.target instanceof HTMLInputElement) current.val = event.target.value;
              },
            }),
          ),
        ),
        div(
          { class: 'form-row' },
          label({ class: 'lbl', for: 'admin-new' }, t('admin.newPassword')),
          div(
            { class: 'ctl' },
            input({
              id: 'admin-new',
              type: 'password',
              value: next,
              autocomplete: 'new-password',
              oninput: (/** @type {Event} */ event) => {
                if (event.target instanceof HTMLInputElement) next.val = event.target.value;
              },
            }),
          ),
        ),
        div(
          { class: 'form-row' },
          label({ class: 'lbl', for: 'admin-confirm' }, t('admin.confirmPassword')),
          div(
            { class: 'ctl' },
            input({
              id: 'admin-confirm',
              type: 'password',
              value: confirmation,
              autocomplete: 'new-password',
              oninput: (/** @type {Event} */ event) => {
                if (event.target instanceof HTMLInputElement) {
                  confirmation.val = event.target.value;
                }
              },
            }),
          ),
        ),
        div(
          {
            class: 'alert',
            role: 'alert',
            style: () => (error.val ? '' : 'display:none'),
          },
          icon('alert', 16),
          span(() => error.val),
        ),
        div(
          {
            class: 'service-saved',
            style: () => (message.val ? '' : 'display:none'),
          },
          icon('check', 15),
          span(() => message.val),
        ),
        div(
          { class: 'form-actions' },
          button(
            {
              class: 'btn primary',
              type: 'submit',
              disabled: () => busy.val,
              onclick: apply,
            },
            icon('check', 16),
            () => (busy.val ? t('common.saving') : t('common.save')),
          ),
        ),
      ),
    ),
  );
}
