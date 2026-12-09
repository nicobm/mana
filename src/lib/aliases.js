// @ts-check

import van from '../vendor/van.js';
import { demoMode } from './demo.js';
import { call } from './rpc.js';

const DEMO_STORAGE_KEY = 'mana-demo-aliases';

/**
 * Display aliases keyed by MAC address. They are stored in /etc/config/mana so
 * they survive reloads and other browsers. This is the only router write mana
 * performs besides the login form.
 *
 * @type {import('../vendor/van.js').State<Record<string, string>>}
 */
export const aliases = van.state({});

/** @type {Map<string, string>} */
const sections = new Map();

/**
 * @returns {Record<string, string>}
 */
function readDemoAliases() {
  try {
    const parsed = JSON.parse(localStorage.getItem(DEMO_STORAGE_KEY) ?? '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};

    /** @type {Record<string, string>} */
    const next = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'string' && value) next[key] = value;
    }
    return next;
  } catch {
    return {};
  }
}

/**
 * @param {Record<string, string>} value
 * @returns {void}
 */
function writeDemoAliases(value) {
  try {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(value));
  } catch {
    // The alias still applies for this session.
  }
}

/**
 * @param {string} id
 * @returns {string}
 */
function sectionName(id) {
  return `client_${id.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')}`;
}

/**
 * Commit only the alias config. If the session cannot call uci.commit, fall
 * back to LuCI's apply+confirm flow.
 *
 * @returns {Promise<void>}
 */
async function commitAliases() {
  try {
    await call('uci', 'commit', { config: 'mana' });
    return;
  } catch {
    // Some builds only expose apply/confirm to the browser session.
  }

  await call('uci', 'apply', { timeout: 10, rollback: true });
  await new Promise((resolve) => setTimeout(resolve, 900));
  await call('uci', 'confirm');
}

/** @returns {Promise<void>} */
export async function loadAliases() {
  if (demoMode) {
    aliases.val = readDemoAliases();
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
 * @param {string} id
 * @param {string} alias
 * @returns {Promise<void>}
 */
export async function saveAlias(id, alias) {
  const value = alias.trim().slice(0, 64);

  if (demoMode) {
    const next = { ...aliases.val };
    if (value) next[id] = value;
    else delete next[id];

    aliases.val = next;
    writeDemoAliases(next);
    return;
  }

  const section = sections.get(id);

  if (section) {
    await call('uci', 'set', {
      config: 'mana',
      section,
      values: { alias: value },
    });
  } else if (value) {
    const name = sectionName(id);
    const created = await call('uci', 'add', {
      config: 'mana',
      type: 'client',
      name,
      values: { id, alias: value },
    });

    sections.set(id, created?.section ?? name);
  } else {
    return;
  }

  await commitAliases();

  const next = { ...aliases.val };
  if (value) next[id] = value;
  else delete next[id];
  aliases.val = next;
}
