// @ts-check

import van from '../vendor/van.js';

const STORAGE_KEY = 'mana-refresh-ms';
const DEFAULT_MS = 10000;

export const REFRESH_OPTIONS = [1000, 2000, 4000, 10000, 30000];

/**
 * @returns {number}
 */
function readRefreshMs() {
  try {
    const value = Number(localStorage.getItem(STORAGE_KEY));
    if (REFRESH_OPTIONS.includes(value)) return value;
  } catch {
    // localStorage may be blocked.
  }

  return DEFAULT_MS;
}

/** @type {import('../vendor/van.js').State<number>} */
export const refreshMs = van.state(readRefreshMs());

/**
 * @param {number} value
 * @returns {void}
 */
export function setRefreshMs(value) {
  const next = REFRESH_OPTIONS.includes(Number(value)) ? Number(value) : DEFAULT_MS;
  refreshMs.val = next;

  try {
    localStorage.setItem(STORAGE_KEY, String(next));
  } catch {
    // The interval still applies for this session.
  }
}
