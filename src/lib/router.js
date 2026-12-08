// @ts-check

import van from '../vendor/van.js';

/**
 * @param {string} hash
 * @returns {string}
 */
function parseHash(hash) {
  const path = hash.replace(/^#/, '');
  return path || '/';
}

/** @type {import('../vendor/van.js').State<string>} */
export const route = van.state(parseHash(location.hash));

/**
 * @returns {void}
 */
export function initRouter() {
  window.addEventListener('hashchange', () => {
    route.val = parseHash(location.hash);
  });
}

/**
 * @param {string} path
 * @returns {void}
 */
export function navigate(path) {
  location.hash = `#${path}`;
}

/**
 * @param {string} path
 * @returns {boolean}
 */
export function isActive(path) {
  return route.val === path;
}
