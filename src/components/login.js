import van from '../vendor/van.js';
import { demoMode } from '../lib/demo.js';
import { t } from '../lib/i18n.js';
import { icon } from './icons.js';
import { languageToggle } from './language-toggle.js';
import { themeToggle } from './theme-toggle.js';

const { div, section, form, h1, h2, p, ul, li, span, a, button, input, label } = van.tags;

// Keep credentials across language re-renders.
const username = van.state('root');
const password = van.state(demoMode ? 'demo' : '');
const showPassword = van.state(false);
const busy = van.state(false);
const error = van.state('');

/**
 * @param {{ onSubmit: (username: string, password: string) => Promise<void> }} props
 * @returns {HTMLElement}
 */
export function loginView(props) {
  /**
   * @param {Event} event
   * @returns {Promise<void>}
   */
  async function submit(event) {
    event.preventDefault();

    if (busy.val) return;

    busy.val = true;
    error.val = '';

    try {
      await props.onSubmit(username.val, password.val);
    } catch (err) {
      error.val = err instanceof Error ? err.message : String(err);
    } finally {
      busy.val = false;
    }
  }

  return div(
    { class: 'auth' },
    section(
      { class: 'auth-hero' },
      div({ class: 'auth-hero-glow' }),
      div(
        { class: 'auth-hero-body' },
        div(
          { class: 'auth-brand' },
          div({ class: 'brand-mark large' }, icon('logo', 28)),
          div(
            div({ class: 'brand-name' }, 'mana'),
            div({ class: 'brand-sub' }, t('brand.sub')),
          ),
        ),
        h2(t('login.heroTitle')),
        p(t('login.heroText')),
        ul(
          { class: 'auth-features' },
          li(icon('check', 17), t('login.featureLive')),
          li(icon('check', 17), t('login.featureServices')),
          li(icon('check', 17), t('login.featureTheme')),
          li(icon('check', 17), t('login.featureClassic')),
        ),
      ),
    ),
    section(
      { class: 'auth-main' },
      div({ class: 'auth-tools' }, languageToggle(), themeToggle()),
      form(
        { class: 'auth-card', onsubmit: submit },
        div(
          { class: 'auth-card-head' },
          div({ class: 'brand-mark large' }, icon('logo', 26)),
          h1(t('login.title')),
          p(t('login.subtitle')),
        ),
        demoMode ? div({ class: 'demo-note' }, icon('spark', 15), span(t('login.demoNote'))) : null,
        () =>
          error.val
            ? div({ class: 'alert', role: 'alert' }, icon('alert', 16), span(error))
            : null,
        div(
          { class: 'field' },
          label({ for: 'username' }, t('login.username')),
          div(
            { class: 'input-wrap' },
            icon('user', 17),
            input({
              id: 'username',
              name: 'username',
              type: 'text',
              autocomplete: 'username',
              autocapitalize: 'none',
              spellcheck: false,
              value: username,
              oninput: (/** @type {Event} */ event) => {
                username.val = event.target instanceof HTMLInputElement ? event.target.value : '';
              },
            }),
          ),
        ),
        div(
          { class: 'field' },
          label({ for: 'password' }, t('login.password')),
          div(
            { class: 'input-wrap' },
            icon('lock', 17),
            input({
              id: 'password',
              name: 'password',
              type: () => (showPassword.val ? 'text' : 'password'),
              autocomplete: 'current-password',
              value: password,
              oninput: (/** @type {Event} */ event) => {
                password.val = event.target instanceof HTMLInputElement ? event.target.value : '';
              },
            }),
            button(
              {
                class: 'field-btn',
                type: 'button',
                'aria-label': () =>
                  showPassword.val ? t('login.hidePassword') : t('login.showPassword'),
                onclick: () => {
                  showPassword.val = !showPassword.val;
                },
              },
              () => icon(showPassword.val ? 'eye-off' : 'eye', 17),
            ),
          ),
        ),
        button(
          { class: 'btn primary auth-submit', type: 'submit', disabled: busy },
          () => (busy.val ? t('login.submitting') : t('login.submit')),
        ),
        p(
          { class: 'auth-foot' },
          t('login.classicFoot'),
          ' ',
          a({ href: '/cgi-bin/luci/' }, '/cgi-bin/luci/'),
          '.',
        ),
      ),
    ),
  );
}
