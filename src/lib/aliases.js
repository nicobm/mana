// @ts-check

import van from '../vendor/van.js';
import { markDemoChange, refreshChanges } from './changes.js';
import { demoMode } from './demo.js';
import { call } from './rpc.js';

/** @type {import('../vendor/van.js').State<Record<string, string>>} */
export const aliases = van.state({});

/** @type {Map<string, string>} */
const sections = new Map();
/** @type {Record<string, string>} */
let demoPersisted = {};

/**
 * @param {string} clientId
 * @returns {string}
 */
function sectionName(clientId) {
  return `client_${clientId.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')}`;
}

/** @returns {Promise<void>} */
export async function loadAliases() {
  if (demoMode) {
    aliases.val = { ...demoPersisted };
    return;
  }

  try {
    const reply = await call('uci', 'get', { config: 'mana' });
    const values = /** @type {Record<string, any>} */ (reply?.values ?? {});
    /** @type {Record<string, string>} */
    const next = {};

    sections.clear();

    for (const [section, value] of Object.entries(values)) {
      const item = /** @type {any} */ (value);
      if (!item || typeof item !== 'object') continue;
      if (typeof item.id === 'string' && typeof item.alias === 'string' && item.alias) {
        next[item.id] = item.alias;
        sections.set(item.id, section);
      }
    }

    aliases.val = next;
  } catch {
    aliases.val = {};
    sections.clear();
  }
}

/**
 * Stage an alias. It is not committed until the global Apply runs.
 *
 * @param {string} clientId
 * @param {string} alias
 * @returns {Promise<void>}
 */
export async function stageAlias(clientId, alias) {
  const next = { ...aliases.val };

  if (alias) next[clientId] = alias;
  else delete next[clientId];

  aliases.val = next;

  if (demoMode) {
    markDemoChange('mana', [
      alias
        ? `uci set mana.${clientId}.alias='${alias}'`
        : `uci del mana.${clientId}.alias`,
    ]);
    return;
  }

  const section = sections.get(clientId);

  if (alias) {
    if (section) {
      await call('uci', 'set', { config: 'mana', section, values: { alias } });
    } else {
      const name = sectionName(clientId);
      const created = await call('uci', 'add', {
        config: 'mana',
        type: 'client',
        name,
        values: { id: clientId, alias },
      });

      sections.set(clientId, created?.section ?? name);
    }
  } else if (section) {
    await call('uci', 'set', { config: 'mana', section, values: { alias: '' } });
  }

  await refreshChanges();
}

/**
 * Reload aliases after apply or discard so the table reflects persisted UCI.
 *
 * @returns {void}
 */
export function initAliases() {
  document.addEventListener('mana:changes-applied', () => {
    if (demoMode) demoPersisted = { ...aliases.val };
    void loadAliases();
  });

  document.addEventListener('mana:changes-reset', () => {
    void loadAliases();
  });
}
