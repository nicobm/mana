// @ts-check

import van from '../vendor/van.js';
import { call } from './rpc.js';

/**
 * @typedef {object} Board
 * @property {string} [model]
 * @property {string} [hostname]
 * @property {string} [system]
 * @property {string} [kernel]
 * @property {{ description?: string, version?: string, revision?: string, target?: string }} [release]
 */

/** @type {import('../vendor/van.js').State<Board | null>} */
export const board = van.state(null);
export const boardLoading = van.state(false);
/** @type {import('../vendor/van.js').State<string | null>} */
export const boardError = van.state(null);
/** @type {import('../vendor/van.js').State<Record<string, unknown> | null>} */
export const features = van.state(null);

/**
 * @returns {Promise<void>}
 */
export async function loadBoard() {
  boardLoading.val = true;
  boardError.val = null;

  try {
    board.val = await call('system', 'board');
  } catch (error) {
    boardError.val = error instanceof Error ? error.message : String(error);
  } finally {
    boardLoading.val = false;
  }
}

/**
 * @returns {Promise<void>}
 */
export async function loadFeatures() {
  try {
    features.val = await call('luci', 'getFeatures');
  } catch {
    features.val = null;
  }
}

/**
 * @returns {void}
 */
export function resetSystem() {
  board.val = null;
  features.val = null;
  boardError.val = null;
}
