import van from '../vendor/van.js';
import { t } from '../lib/i18n.js';
import { setTheme, theme } from '../lib/theme.js';
import { icon } from './icons.js';

const { div, button } = van.tags;

/**
 * @param {'auto' | 'light' | 'dark'} mode
 * @param {'auto' | 'sun' | 'moon'} iconName
 * @param {string} label
 * @returns {HTMLButtonElement}
 */
function themeButton(mode, iconName, label) {
  return button(
    {
      type: 'button',
      class: () => `seg${theme.val === mode ? ' active' : ''}`,
      'aria-label': label,
      title: label,
      onclick: () => setTheme(mode),
    },
    icon(iconName, 16),
  );
}

/**
 * @returns {HTMLElement}
 */
export function themeToggle() {
  return div(
    { class: 'segmented', role: 'group', 'aria-label': t('theme.auto') },
    themeButton('auto', 'auto', t('theme.auto')),
    themeButton('light', 'sun', t('theme.light')),
    themeButton('dark', 'moon', t('theme.dark')),
  );
}
