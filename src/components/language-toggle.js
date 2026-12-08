import van from '../vendor/van.js';
import { lang, setLang, t } from '../lib/i18n.js';

const { div, button, span } = van.tags;

/**
 * @param {'en' | 'es'} code
 * @param {string} label
 * @param {string} flag
 * @returns {HTMLButtonElement}
 */
function langButton(code, label, flag) {
  return button(
    {
      type: 'button',
      class: () => `seg${lang.val === code ? ' active' : ''}`,
      'aria-label': () => `${t('topbar.language')}: ${label}`,
      title: label,
      onclick: () => setLang(code),
    },
    span({ class: 'flag', 'aria-hidden': 'true' }, flag),
  );
}

/**
 * @returns {HTMLElement}
 */
export function languageToggle() {
  return div(
    { class: 'segmented language-toggle', role: 'group', 'aria-label': () => t('topbar.language') },
    langButton('es', 'Español', '🇪🇸'),
    langButton('en', 'English', '🇬🇧'),
  );
}
