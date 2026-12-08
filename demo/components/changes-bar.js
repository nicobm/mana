import van from '../vendor/van.js';
import {
  applyChanges,
  changesError,
  changesStatus,
  clearChangesError,
  discardChanges,
  pendingCount,
} from '../lib/changes.js';
import { t } from '../lib/i18n.js';
import { icon } from './icons.js';

const { div, span, button } = van.tags;

/** @returns {string} */
function message() {
  const status = changesStatus.val;
  const count = pendingCount.val;

  if (status === 'applying') return t('changes.applying');
  if (status === 'applied') return t('changes.applied');
  if (status === 'error') {
    return changesError.val === 'changes.confirmError'
      ? t('changes.confirmError')
      : t('changes.error', { error: changesError.val });
  }

  return count === 1 ? t('changes.one') : t('changes.many', { count });
}

/**
 * The bar is always mounted so its visibility, text and actions stay reactive.
 *
 * @returns {HTMLElement}
 */
export function changesBar() {
  return div(
    {
      class: () => `changes-bar ${changesStatus.val}`,
      style: () =>
        pendingCount.val || changesStatus.val !== 'idle' ? '' : 'display:none',
    },
    span({ class: 'changes-dot' }),
    div(
      { class: 'changes-text' },
      span(() => message()),
    ),
    () =>
      changesStatus.val === 'idle'
        ? div(
            { class: 'changes-actions' },
            button(
              { class: 'btn small', type: 'button', onclick: () => discardChanges() },
              t('changes.discard'),
            ),
            button(
              { class: 'btn small primary', type: 'button', onclick: () => applyChanges() },
              t('changes.apply'),
            ),
          )
        : changesStatus.val === 'applying'
          ? span({ class: 'spinner small' })
          : button(
              {
                class: 'icon-btn',
                type: 'button',
                'aria-label': t('common.cancel'),
                onclick: () => clearChangesError(),
              },
              icon('close', 15),
            ),
  );
}
