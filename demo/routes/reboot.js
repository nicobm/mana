import van from '../vendor/van.js';
import { icon } from '../components/icons.js';
import { demoMode } from '../lib/demo.js';
import { t } from '../lib/i18n.js';
import { call } from '../lib/rpc.js';

const { div, section, span, p, h2, button } = van.tags;

const confirming = van.state(false);
const busy = van.state(false);
const message = van.state('');
const error = van.state('');

/** @returns {Promise<void>} */
async function reboot() {
  if (busy.val) return;

  busy.val = true;
  error.val = '';
  message.val = '';

  try {
    if (demoMode) {
      await new Promise((resolve) => setTimeout(resolve, 700));
      message.val = t('reboot.demo');
    } else {
      message.val = t('reboot.rebooting');
      await call('system', 'reboot');
    }
  } catch (err) {
    error.val = t('reboot.error', {
      error: err instanceof Error ? err.message : String(err),
    });
  } finally {
    busy.val = false;
    confirming.val = false;
  }
}

/** @returns {HTMLElement} */
export function rebootPage() {
  return div(
    div(
      { class: 'page-head' },
      div(
        div({ class: 'breadcrumb' }, t('nav.system')),
        h2({ class: 'page-title' }, t('reboot.title')),
        p({ class: 'page-sub' }, t('reboot.subtitle')),
      ),
    ),
    section(
      { class: 'panel' },
      div(
        { class: 'panel-b' },
        div(
          { class: 'caution' },
          icon('alert', 18),
          span(t('reboot.warning')),
        ),
        () => (error.val ? div({ class: 'alert', role: 'alert' }, icon('alert', 16), span(error.val)) : null),
        () => (message.val ? div({ class: 'service-saved' }, icon('check', 15), span(message)) : null),
        () =>
          confirming.val
            ? div(
                { class: 'service-actions' },
                button(
                  { class: 'btn', type: 'button', onclick: () => (confirming.val = false) },
                  t('reboot.cancel'),
                ),
                button(
                  { class: 'btn danger', type: 'button', disabled: busy, onclick: reboot },
                  icon('refresh', 16),
                  () => (busy.val ? t('reboot.rebooting') : t('reboot.confirm')),
                ),
              )
            : button(
                {
                  class: 'btn danger',
                  type: 'button',
                  onclick: () => {
                    confirming.val = true;
                  },
                },
                icon('refresh', 16),
                t('reboot.button'),
              ),
      ),
    ),
  );
}
