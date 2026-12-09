import van from '../vendor/van.js';
import { collectDiagnostics } from '../lib/diagnostics.js';
import { t } from '../lib/i18n.js';
import { icon } from './icons.js';

const { div, button, dialog, h2, p, pre, span } = van.tags;

/** @type {HTMLDialogElement | null} */
let dialogEl = null;
const report = van.state('');
const copyState = van.state(/** @type {'idle' | 'copied' | 'error'} */ ('idle'));

/** @returns {void} */
function openDiagnostics() {
  report.val = collectDiagnostics();
  copyState.val = 'idle';
  dialogEl?.showModal();
}

/** @returns {Promise<void>} */
async function copyReport() {
  try {
    await navigator.clipboard.writeText(report.val);
    copyState.val = 'copied';
  } catch {
    copyState.val = 'error';
  }
}

/** @returns {HTMLElement} */
export function diagnosticsButton() {
  return button(
    {
      class: 'btn small diagnostics-btn',
      type: 'button',
      title: t('diagnostics.hint'),
      onclick: openDiagnostics,
    },
    icon('logs', 14),
    span({ class: 'diagnostics-label' }, t('diagnostics.button')),
  );
}

/** @returns {HTMLDialogElement} */
export function diagnosticsDialog() {
  dialogEl = dialog(
    {
      class: 'diagnostics-dialog',
      onclick: (/** @type {Event} */ event) => {
        if (event.target === dialogEl) dialogEl?.close();
      },
    },
    div(
      { class: 'diagnostics-head' },
      h2(t('diagnostics.title')),
      button(
        {
          class: 'icon-btn',
          type: 'button',
          'aria-label': t('common.close'),
          onclick: () => dialogEl?.close(),
        },
        icon('close', 16),
      ),
    ),
    div(
      { class: 'diagnostics-body' },
      p(t('diagnostics.hint')),
      pre({ class: 'diagnostics-pre' }, report),
    ),
    div(
      { class: 'diagnostics-foot' },
      span(
        { class: 'diagnostics-status' },
        () =>
          copyState.val === 'copied'
            ? t('diagnostics.copied')
            : copyState.val === 'error'
              ? t('diagnostics.copyError')
              : '',
      ),
      button(
        { class: 'btn small primary', type: 'button', onclick: copyReport },
        icon('check', 14),
        () => (copyState.val === 'copied' ? t('diagnostics.copied') : t('diagnostics.copy')),
      ),
    ),
  );

  return dialogEl;
}
