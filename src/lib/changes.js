// @ts-check

import van from '../vendor/van.js';
import { demoMode } from './demo.js';
import { call } from './rpc.js';

export const pendingCount = van.state(0);
/** @type {import('../vendor/van.js').State<Set<string>>} */
export const pendingConfigs = van.state(new Set());
/** @type {import('../vendor/van.js').State<'idle' | 'applying' | 'applied' | 'error'>} */
export const changesStatus = van.state('idle');
export const changesError = van.state('');
/** @type {import('../vendor/van.js').State<Record<string, any[]>>} */
export const changesData = van.state({});
/** @type {import('../vendor/van.js').State<boolean>} */
export const changesOpen = van.state(false);

/** @type {Record<string, any[]>} */
let demoChanges = {};

/**
 * @param {Record<string, any[]>} data
 * @returns {number}
 */
function countRecords(data) {
  return Object.values(data).reduce(
    (total, records) => total + Math.max(1, records.length),
    0,
  );
}

/**
 * @param {number} ms
 * @returns {Promise<void>}
 */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * POST a LuCI controller endpoint using the HttpOnly session cookie.
 *
 * @param {string} path
 * @param {Record<string, string>} [fields]
 * @returns {Promise<any>}
 */
async function postForm(path, fields = {}) {
  const response = await fetch(path, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields),
  });

  if (!response.ok) {
    throw new Error(`LuCI responded HTTP ${response.status}.`);
  }

  const text = await response.text();
  if (!text) return null;

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/**
 * @returns {Promise<void>}
 */
export async function refreshChanges() {
  if (demoMode) {
    changesData.val = { ...demoChanges };
    pendingConfigs.val = new Set(Object.keys(demoChanges));
    pendingCount.val = countRecords(demoChanges);
    return;
  }

  try {
    const reply = await call('uci', 'changes');
    /** @type {Record<string, unknown[]>} */
    const changes = reply?.changes ?? {};
    const configs = new Set(Object.keys(changes));
    const count = [...configs].reduce(
      (total, config) => total + (changes[config]?.length ?? 0),
      0,
    );

    changesData.val = changes;
    pendingConfigs.val = configs;
    pendingCount.val = count;
    changesError.val = '';
  } catch (error) {
    changesError.val = error instanceof Error ? error.message : String(error);
  }
}

/**
 * Demo helper: mark a config as having staged changes. Optional records are
 * rendered verbatim in the changes dialog.
 *
 * @param {string} config
 * @param {string[]} [records]
 * @returns {void}
 */
export function markDemoChange(config, records = []) {
  demoChanges[config] = [...(demoChanges[config] ?? []), ...records];
  changesData.val = { ...demoChanges };
  pendingConfigs.val = new Set(Object.keys(demoChanges));
  pendingCount.val = countRecords(demoChanges);
}

/**
 * @returns {Promise<void>}
 */
export async function applyChanges() {
  if (!pendingCount.val || changesStatus.val === 'applying') return;

  changesStatus.val = 'applying';
  changesError.val = '';

  try {
    if (demoMode) {
      await sleep(900);
      demoChanges = {};
      changesData.val = {};
      pendingConfigs.val = new Set();
      pendingCount.val = 0;
      changesStatus.val = 'applied';
      document.dispatchEvent(new CustomEvent('mana:changes-applied'));
      window.setTimeout(() => {
        if (changesStatus.val === 'applied') changesStatus.val = 'idle';
      }, 3500);
      return;
    }

    // LuCI's controller applies with rollback protection and returns a token.
    const result = await postForm('/cgi-bin/luci/admin/uci/apply_rollback');
    const token = result && typeof result.token === 'string' ? result.token : null;

    if (!token) {
      await refreshChanges();
      if (!pendingCount.val) {
        changesStatus.val = 'idle';
        return;
      }
      throw new Error('The router did not return a rollback token.');
    }

    // Wait for the settings to become effective, then confirm like LuCI does.
    await sleep(4000);
    await postForm('/cgi-bin/luci/admin/uci/confirm', { token });

    changesStatus.val = 'applied';
    document.dispatchEvent(new CustomEvent('mana:changes-applied'));
    await refreshChanges();

    window.setTimeout(() => {
      window.location.reload();
    }, 1600);
  } catch (error) {
    changesStatus.val = 'error';
    changesError.val = error instanceof Error ? error.message : String(error);
  }
}

/**
 * @returns {Promise<void>}
 */
export async function discardChanges() {
  if (!pendingCount.val || changesStatus.val === 'applying') return;

  changesStatus.val = 'applying';
  changesError.val = '';

  try {
    if (demoMode) {
      await sleep(300);
      demoChanges = {};
      changesData.val = {};
      pendingConfigs.val = new Set();
      pendingCount.val = 0;
      changesStatus.val = 'idle';
      return;
    }

    await postForm('/cgi-bin/luci/admin/uci/revert');
    await refreshChanges();
    changesStatus.val = 'idle';
    document.dispatchEvent(new CustomEvent('mana:changes-reset'));
  } catch (error) {
    changesStatus.val = 'error';
    changesError.val = error instanceof Error ? error.message : String(error);
  }
}

/**
 * @returns {void}
 */
export function resetChanges() {
  demoChanges = {};
  changesData.val = {};
  pendingConfigs.val = new Set();
  pendingCount.val = 0;
  changesStatus.val = 'idle';
  changesError.val = '';
}

/**
 * @returns {void}
 */
export function clearChangesError() {
  changesError.val = '';
  if (changesStatus.val === 'error') changesStatus.val = 'idle';
}
