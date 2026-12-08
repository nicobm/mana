import van from '../vendor/van.js';
import { icon } from '../components/icons.js';
import { demoMode } from '../lib/demo.js';
import { formatBytes } from '../lib/format.js';
import { t } from '../lib/i18n.js';

const { div, section, span, p, h2, input, label, button } = van.tags;

const file = van.state(/** @type {{ name: string, size: number } | null} */ (null));
const applying = van.state(false);
const message = van.state('');
const error = van.state('');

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

    await new Promise((resolve) => setTimeout(resolve, 1100));
    message.val = t('flash.demoNote');
  } finally {
    applying.val = false;
  }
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
  );
}
