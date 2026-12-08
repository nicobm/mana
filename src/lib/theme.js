// @ts-check

import van from '../vendor/van.js';

const STORAGE_KEY = 'mana-theme-mode';
const media = window.matchMedia('(prefers-color-scheme: dark)');

/** @typedef {'auto' | 'light' | 'dark'} ThemeMode */

/** @type {import('../vendor/van.js').State<boolean>} */
export const systemDark = van.state(media.matches);

/**
 * @returns {ThemeMode}
 */
function readTheme() {
  try {
    const value = localStorage.getItem(STORAGE_KEY);

    if (value === 'light' || value === 'dark' || value === 'auto') return value;
  } catch {
    // localStorage may be blocked.
  }

  return 'auto';
}

/** @type {import('../vendor/van.js').State<ThemeMode>} */
export const theme = van.state(readTheme());

/**
 * @param {ThemeMode} mode
 * @returns {'light' | 'dark'}
 */
export function resolveTheme(mode) {
  if (mode === 'auto') return systemDark.val ? 'dark' : 'light';
  return mode;
}

/**
 * @param {'light' | 'dark'} resolved
 * @returns {void}
 */
function applyResolved(resolved) {
  document.documentElement.dataset.theme = resolved;
  document.documentElement.style.colorScheme = resolved;

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', resolved === 'dark' ? '#0a0f14' : '#f4f6f8');
}

/**
 * @param {ThemeMode} mode
 * @returns {void}
 */
export function setTheme(mode) {
  theme.val = mode;
}

/**
 * @returns {void}
 */
export function initTheme() {
  van.derive(() => {
    const resolved = resolveTheme(theme.val);
    applyResolved(resolved);

    try {
      localStorage.setItem(STORAGE_KEY, theme.val);
    } catch {
      // Without persistence, the change still applies.
    }
  });

  media.addEventListener('change', (event) => {
    systemDark.val = event.matches;
  });

  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY) return;

    theme.val = readTheme();
  });
}
