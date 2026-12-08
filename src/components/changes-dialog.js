import van from '../vendor/van.js';
import { changesData, changesOpen, pendingCount } from '../lib/changes.js';
import { t } from '../lib/i18n.js';
import { icon } from './icons.js';

const { div, h2, h3, p, pre, button } = van.tags;

/**
 * @param {string} config
 * @param {any} change
 * @returns {string}
 */
function describeChange(config, change) {
  if (typeof change === 'string') return change;

  if (!Array.isArray(change) || !change.length) {
    return `# ${config}: ${JSON.stringify(change)}`;
  }

  const [type, section, option, value] = change;

  switch (type) {
    case 'add':
      return `uci add ${config} ${change[2] ?? ''} # =${section}`;
    case 'set':
      return change.length >= 4
        ? `uci set ${config}.${section}.${option}='${value}'`
        : `uci set ${config}.${section}='${option}'`;
    case 'remove':
      return change.length >= 3
        ? `uci del ${config}.${section}.${option}`
        : `uci del ${config}.${section}`;
    case 'order':
      return `uci reorder ${config}.${section}=${option}`;
    case 'list-add':
      return `uci add_list ${config}.${section}.${option}='${value}'`;
    case 'list-del':
      return `uci del_list ${config}.${section}.${option}='${value}'`;
    case 'rename':
      return change.length >= 4
        ? `uci rename ${config}.${section}.${option}=${value}`
        : `uci rename ${config}.${section}=${option}`;
    default:
      return `# ${config}: ${change.slice(1).join(' ')}`;
  }
}

/** @returns {HTMLElement} */
export function changesDialog() {
  return () => {
    const data = changesData.val;
    const configs = Object.keys(data).sort();

    return div(
      {
        class: 'changes-modal-scrim',
        style: () => (changesOpen.val ? '' : 'display:none'),
        onclick: () => {
          changesOpen.val = false;
        },
      },
      div(
        {
          class: 'changes-modal',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': t('changes.title'),
          onclick: (/** @type {Event} */ event) => event.stopPropagation(),
        },
        div(
          { class: 'changes-modal-head' },
          h2(t('changes.title')),
          button(
            {
              class: 'icon-btn',
              type: 'button',
              'aria-label': t('common.close'),
              onclick: () => {
                changesOpen.val = false;
              },
            },
            icon('close', 16),
          ),
        ),
        div(
          { class: 'changes-modal-body' },
          configs.length
            ? configs.map((config) => {
                const records = data[config] ?? [];
                const lines = records.length
                  ? records.map((record) => describeChange(config, record))
                  : [t('changes.demoConfig', { config })];

                return div(
                  { class: 'changes-group' },
                  h3(`/etc/config/${config}`),
                  pre({ class: 'changes-pre' }, lines.join('\n')),
                );
              })
            : p({ class: 'muted' }, t('changes.empty')),
        ),
        div(
          { class: 'changes-modal-foot' },
          spanCount(),
          button(
            {
              class: 'btn',
              type: 'button',
              onclick: () => {
                changesOpen.val = false;
              },
            },
            t('common.close'),
          ),
        ),
      ),
    );
  };
}

/** @returns {HTMLElement} */
function spanCount() {
  return p(
    { class: 'changes-modal-count' },
    () => t('changes.count', { count: pendingCount.val }),
  );
}
