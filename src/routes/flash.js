import van from '../vendor/van.js';
import { icon } from '../components/icons.js';
import { demoMode } from '../lib/demo.js';
import { formatBytes } from '../lib/format.js';
import { t } from '../lib/i18n.js';
import { call } from '../lib/rpc.js';

const { div, section, span, p, h2, input, label, button } = van.tags;

const file = van.state(/** @type {{ name: string, size: number } | null} */ (null));
const applying = van.state(false);
const message = van.state('');
const error = van.state('');
const resetOpen = van.state(false);
const resetCountdown = van.state(10);
const resetting = van.state(false);
const resetMessage = van.state('');
const resetError = van.state('');

/** @type {number | null} */
let resetTimer = null;
let resetDeadline = 0;

/**
 * @param {number} ms
 * @returns {Promise<void>}
 */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** @returns {void} */
function clearResetTimer() {
  if (resetTimer !== null) {
    window.clearInterval(resetTimer);
    resetTimer = null;
  }
}

/** @returns {void} */
function openReset() {
  clearResetTimer();
  resetError.val = '';
  resetMessage.val = '';
  resetCountdown.val = 10;
  resetDeadline = Date.now() + 10_000;
  resetOpen.val = true;

  resetTimer = window.setInterval(() => {
    const remaining = Math.max(0, Math.ceil((resetDeadline - Date.now()) / 1000));
    resetCountdown.val = remaining;

    if (remaining === 0) clearResetTimer();
  }, 250);
}

/** @returns {void} */
function closeReset() {
  clearResetTimer();
  resetOpen.val = false;
}

/** @returns {Promise<void>} */
async function performReset() {
  const remaining = Math.max(0, Math.ceil((resetDeadline - Date.now()) / 1000));
  resetCountdown.val = remaining;

  if (remaining > 0 || resetting.val) return;

  clearResetTimer();
  resetOpen.val = false;
  resetting.val = true;
  resetError.val = '';
  resetMessage.val = '';

  try {
    if (demoMode) {
      await sleep(900);
      resetMessage.val = t('flash.resetDemo');
      resetting.val = false;
      return;
    }

    const result = await call('file', 'exec', {
      command: '/sbin/firstboot',
      params: ['-r', '-y'],
    });

    if (result && result.code !== 0) {
      resetting.val = false;
      resetError.val = t('flash.resetError', {
        error: result.stderr || `exit ${result.code}`,
      });
      return;
    }

    // A successful firstboot erases the overlay and reboots; the connection
    // usually drops before the RPC can answer.
    resetMessage.val = t('flash.resetting');
  } catch {
    // The reboot commonly closes the connection before the reply arrives.
    resetMessage.val = t('flash.resetting');
  }
}

/**
 * @param {Event} event
 * @returns {void}
 */
function onFile(event) {
  const selected = event.target instanceof HTMLInputElement ? event.target.files?.[0] : null;
  file.val = selected ? { name: selected.name, size: selected.size } : null;
  message.val = '';
  error.val = '';
}

/** @returns {Promise<void>} */
async function apply() {
  if (!file.val || applying.val) return;

  applying.val = true;
  message.val = '';
  error.val = '';

  try {
    if (!demoMode) {
      error.val = t('flash.realNote');
      return;
    }

    await sleep(1100);
    message.val = t('flash.demoNote');
  } finally {
    applying.val = false;
  }
}

/** @returns {HTMLElement} */
function resetDialog() {
  return div(
    {
      class: 'changes-modal-scrim',
      style: () => (resetOpen.val ? '' : 'display:none'),
      onclick: closeReset,
    },
    div(
      {
        class: 'changes-modal confirm-modal',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': t('flash.resetTitle'),
        onclick: (/** @type {Event} */ event) => event.stopPropagation(),
      },
      div(
        { class: 'changes-modal-head' },
        h2(t('flash.resetTitle')),
        button(
          {
            class: 'icon-btn',
            type: 'button',
            'aria-label': t('common.cancel'),
            disabled: () => resetting.val,
            onclick: closeReset,
          },
          icon('close', 16),
        ),
      ),
      div(
        { class: 'changes-modal-body' },
        p(t('flash.resetWarning')),
        p(
          { class: 'reset-countdown', 'aria-live': 'polite' },
          () =>
            resetCountdown.val > 0
              ? t('flash.resetCountdown', { seconds: resetCountdown.val })
              : t('flash.resetReady'),
        ),
      ),
      div(
        { class: 'changes-modal-foot' },
        button(
          {
            class: 'btn',
            type: 'button',
            disabled: () => resetting.val,
            onclick: closeReset,
          },
          t('common.cancel'),
        ),
        button(
          {
            class: 'btn danger',
            type: 'button',
            disabled: () => resetCountdown.val > 0 || resetting.val,
            onclick: performReset,
          },
          () => (resetting.val ? t('flash.resetting') : t('flash.resetConfirm')),
        ),
      ),
    ),
  );
}

/** @returns {HTMLElement} */
export function flashPage() {
  return div(
    div(
      { class: 'page-head' },
      div(
        div({ class: 'breadcrumb' }, t('nav.system')),
        h2({ class: 'page-title' }, t('flash.title')),
        p({ class: 'page-sub' }, t('flash.subtitle')),
      ),
    ),
    section(
      { class: 'panel flash-panel' },
      div(
        { class: 'panel-b' },
        div(
          { class: 'file-picker' },
          label({ class: 'btn', for: 'firmware-file' }, icon('packages', 16), t('flash.select')),
          input({
            id: 'firmware-file',
            class: 'file-input',
            type: 'file',
            accept: '.bin,.img',
            onchange: onFile,
          }),
          span(
            { class: 'file-name mono' },
            () =>
              file.val
                ? `${file.val.name} · ${formatBytes(file.val.size)}`
                : t('flash.none'),
          ),
          button(
            {
              class: 'btn primary flash-apply',
              type: 'button',
              disabled: () => !file.val || applying.val,
              onclick: apply,
            },
            icon('refresh', 16),
            () => (applying.val ? t('flash.flashing') : t('flash.apply')),
          ),
        ),
        () =>
          error.val
            ? div({ class: 'alert', role: 'alert' }, icon('alert', 16), span(error.val))
            : null,
        () =>
          message.val
            ? div({ class: 'service-saved' }, icon('check', 15), span(message.val))
            : null,
      ),
    ),
    section(
      { class: 'panel flash-panel' },
      div({ class: 'panel-h' }, h2(t('flash.resetTitle'))),
      div(
        { class: 'panel-b' },
        p({ class: 'service-note' }, t('flash.resetWarning')),
        div(
          { class: 'service-actions' },
          button(
            {
              class: 'btn danger',
              type: 'button',
              disabled: () => resetting.val,
              onclick: openReset,
            },
            icon('alert', 16),
            t('flash.resetTitle'),
          ),
        ),
        div(
          {
            class: 'alert',
            role: 'alert',
            style: () => (resetError.val ? '' : 'display:none'),
          },
          icon('alert', 16),
          span(() => resetError.val),
        ),
        div(
          {
            class: 'service-saved',
            style: () => (resetMessage.val ? '' : 'display:none'),
          },
          icon('check', 15),
          span(() => resetMessage.val),
        ),
      ),
    ),
    resetDialog(),
  );
}
