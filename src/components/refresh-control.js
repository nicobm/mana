import van from '../vendor/van.js';
import { REFRESH_OPTIONS, refreshMs, setRefreshMs } from '../lib/refresh.js';
import { t } from '../lib/i18n.js';
import { icon } from './icons.js';

const { div, span, select, option } = van.tags;

/**
 * Compact refresh-interval picker. The minimum is 1 second and the choice is
 * shared by every page, so the Overview and WireGuard stay in sync.
 *
 * @param {{ compact?: boolean }} [options]
 * @returns {HTMLElement}
 */
export function refreshControl({ compact = false } = {}) {
  return div(
    { class: `refresh-control${compact ? ' compact' : ''}`, title: t('common.refreshAria') },
    icon('clock', 14),
    compact ? null : span(t('common.refresh')),
    select(
      {
        class: 'refresh-select',
        'aria-label': t('common.refreshAria'),
        onchange: (/** @type {Event} */ event) => {
          if (event.target instanceof HTMLSelectElement) {
            setRefreshMs(Number(event.target.value));
          }
        },
      },
      REFRESH_OPTIONS.map((ms) =>
        option({ value: String(ms), selected: refreshMs.val === ms }, `${ms / 1000}s`),
      ),
    ),
  );
}
