import van from '../vendor/van.js';
import { icon } from '../components/icons.js';
import { markDemoChange, refreshChanges } from '../lib/changes.js';
import { demoMode } from '../lib/demo.js';
import { t } from '../lib/i18n.js';
import { call } from '../lib/rpc.js';

const { div, section, span, p, h2, code, input, button, label } = van.tags;

const forwards = van.state(/** @type {string[]} */ ([]));
const peerdns = van.state(true);
const sectionKey = van.state('@dnsmasq[0]');
const newForward = van.state('');
const loading = van.state(false);
const saving = van.state(false);
const error = van.state('');
const staged = van.state('');

let loaded = false;

/** @returns {Promise<void>} */
async function load() {
  if (loaded) return;
  loaded = true;

  if (demoMode) return;

  loading.val = true;
  error.val = '';

  try {
    const [dhcp, network] = await Promise.all([
      call('uci', 'get', { config: 'dhcp' }),
      call('uci', 'get', { config: 'network' }),
    ]);

    const values = dhcp?.values ?? {};
    const entry = Object.entries(values).find(
      ([key]) => key === 'dnsmasq' || key.startsWith('@dnsmasq'),
    );

    if (entry) {
      sectionKey.val = entry[0];
      const server = /** @type {any} */ (entry[1])?.server;
      forwards.val = Array.isArray(server) ? server : server ? [server] : [];
    }

    const wan = network?.values?.wan ?? {};
    peerdns.val = wan.peerdns == null ? true : wan.peerdns === '1' || wan.peerdns === true;
  } catch (err) {
    error.val = err instanceof Error ? err.message : String(err);
  } finally {
    loading.val = false;
  }
}

/** @returns {void} */
function addForward() {
  const value = newForward.val.trim();
  if (!value) return;

  forwards.val = [...forwards.val, value];
  newForward.val = '';
}

/**
 * @param {number} index
 * @returns {void}
 */
function removeForward(index) {
  forwards.val = forwards.val.filter((_, position) => position !== index);
}

/** @returns {Promise<void>} */
async function save() {
  if (saving.val) return;

  saving.val = true;
  error.val = '';
  staged.val = '';

  try {
    if (demoMode) {
      markDemoChange('dhcp', [
        `uci set dhcp.${sectionKey.val}.server='${forwards.val.join(' ')}'`,
      ]);
      markDemoChange('network', [
        `uci set network.wan.peerdns='${peerdns.val ? '1' : '0'}'`,
      ]);
    } else {
      await call('uci', 'set', {
        config: 'dhcp',
        section: sectionKey.val,
        values: { server: forwards.val },
      });
      await call('uci', 'set', {
        config: 'network',
        section: 'wan',
        values: { peerdns: peerdns.val ? '1' : '0' },
      });
      await refreshChanges();
    }

    staged.val = t('dnsPage.staged');
  } catch (err) {
    error.val = err instanceof Error ? err.message : String(err);
  } finally {
    saving.val = false;
  }
}

/** @returns {HTMLElement} */
export function dnsPage() {
  void load();

  return div(
    div(
      { class: 'page-head' },
      div(
        div({ class: 'breadcrumb' }, t('nav.network')),
        h2({ class: 'page-title' }, t('dnsPage.title')),
        p({ class: 'page-sub' }, t('dnsPage.subtitle')),
      ),
    ),
    () => (loading.val ? section({ class: 'panel' }, div({ class: 'empty tall' }, div({ class: 'spinner' }))) : null),
    () => (error.val ? div({ class: 'alert', role: 'alert' }, icon('alert', 16), span(error.val)) : null),
    section(
      { class: 'panel' },
      div({ class: 'panel-h' }, h2(t('dnsPage.forwards'))),
      div(
        { class: 'panel-b' },
        () =>
          forwards.val.length
            ? div(
                { class: 'dns-forwards' },
                forwards.val.map((entry, index) =>
                  span(
                    { class: 'dns-forward' },
                    code(entry),
                    button(
                      {
                        class: 'icon-btn',
                        type: 'button',
                        'aria-label': t('common.cancel'),
                        onclick: () => removeForward(index),
                      },
                      icon('close', 14),
                    ),
                  ),
                ),
              )
            : p({ class: 'muted' }, t('dnsPage.empty')),
        div(
          { class: 'dns-add' },
          input({
            type: 'text',
            value: newForward,
            placeholder: t('dnsPage.placeholder'),
            oninput: (/** @type {Event} */ event) => {
              if (event.target instanceof HTMLInputElement) newForward.val = event.target.value;
            },
          }),
          button({ class: 'btn', type: 'button', onclick: addForward }, t('dnsPage.add')),
        ),
        div(
          { class: 'dns-peer-row' },
          label(
            { class: 'toggle-row' },
            input({
              type: 'checkbox',
              checked: peerdns.val,
              onchange: (/** @type {Event} */ event) => {
                if (event.target instanceof HTMLInputElement) peerdns.val = event.target.checked;
              },
            }),
            span(t('dnsPage.peerdns')),
          ),
          p({ class: 'service-note' }, t('dnsPage.peerdnsHelp')),
        ),
      ),
    ),
    () => (staged.val ? div({ class: 'service-saved' }, icon('check', 15), span(staged)) : null),
    div(
      { class: 'service-actions' },
      button(
        { class: 'btn primary', type: 'button', disabled: saving, onclick: save },
        icon('check', 16),
        () => (saving.val ? t('common.saving') : t('common.save')),
      ),
    ),
  );
}
