import van from '../vendor/van.js';
import { t } from '../lib/i18n.js';
import { icon } from './icons.js';

const { div } = van.tags;

/**
 * @returns {HTMLElement}
 */
export function splash() {
  return div(
    { class: 'splash' },
    div(
      { class: 'splash-brand' },
      div({ class: 'brand-mark' }, icon('logo', 24)),
      div({ class: 'brand-name' }, 'mana'),
    ),
    div({ class: 'spinner', role: 'status', 'aria-label': t('common.loading') }),
  );
}
