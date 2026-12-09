// @ts-check

import van from '../vendor/van.js';

const STORAGE_KEY = 'mana-aliases';

/**
 * Display aliases keyed by MAC address. They live only in this browser's
 * localStorage; mana never writes them to the router.
 *
 * @type {import('../vendor/van.js').State<Record<string, string>>}
 */
export const aliases = van.state({});

/**
 * @returns {Record<string, string>}
 */
function readAliases() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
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
function writeAliases(value) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    // The alias still applies for this session.
  }
}

/** @returns {Promise<void>} */
export async function loadAliases() {
  aliases.val = readAliases();
}

/**
 * @param {string} id
 * @param {string} alias
 * @returns {Promise<void>}
 */
export async function saveAlias(id, alias) {
  const value = alias.trim().slice(0, 64);
  const next = { ...aliases.val };

  if (value) next[id] = value;
  else delete next[id];

  aliases.val = next;
  writeAliases(next);
}
