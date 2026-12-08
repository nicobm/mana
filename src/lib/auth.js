// @ts-check

import { demoDelay, demoLogin, demoLogout, demoMode, demoSession } from './demo.js';
import { call, RpcError } from './rpc.js';

/**
 * @typedef {object} SessionInfo
 * @property {string} username
 * @property {Record<string, unknown>} values
 */

/**
 * @returns {Promise<boolean>}
 */
async function probeAuthenticated() {
  try {
    await call('uci', 'get', { config: 'luci' });
    return true;
  } catch (error) {
    if (error instanceof RpcError && error.code === -32002) return false;
    throw error;
  }
}

/**
 * @returns {Promise<SessionInfo | null>}
 */
export async function getSession() {
  if (demoMode) {
    await demoDelay();
    return demoSession();
  }

  try {
    const reply = await call('session', 'get');
    const values = reply?.values ?? {};
    const username = typeof values.username === 'string' ? values.username : '';

    return username ? { username, values } : null;
  } catch (error) {
    if (!(error instanceof RpcError) || error.code !== -32002) throw error;

    // Some builds do not expose session.get to their own SID.
    if (await probeAuthenticated()) return { username: 'root', values: {} };

    return null;
  }
}

/**
 * LuCI login is a form POST, not JSON-RPC.
 *
 * @param {string} username
 * @param {string} password
 * @returns {Promise<void>}
 */
export async function login(username, password) {
  if (demoMode) {
    await demoDelay();

    if (!username.trim() || !password) {
      throw new Error('En el demo podés usar cualquier usuario y contraseña.');
    }

    demoLogin(username.trim());
    return;
  }

  const response = await fetch('/cgi-bin/luci/', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      luci_username: username,
      luci_password: password,
    }),
    redirect: 'follow',
  });

  const loginRequired = response.headers.get('X-LuCI-Login-Required') === 'yes';

  if (response.status === 403 || loginRequired) {
    throw new Error('Usuario o contraseña incorrectos.');
  }

  if (!response.ok) {
    throw new Error(`El router respondió HTTP ${response.status}.`);
  }
}

/**
 * Verify a username/password pair without touching the current browser session.
 *
 * @param {string} username
 * @param {string} password
 * @returns {Promise<boolean>}
 */
export async function verifyPassword(username, password) {
  if (demoMode) return Boolean(password);

  try {
    const response = await fetch('/cgi-bin/luci/', {
      method: 'POST',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        luci_username: username,
        luci_password: password,
      }),
      // The login endpoint redirects after a successful auth. Following that
      // redirect without cookies would send an unauthenticated request and
      // look like a wrong password, so inspect the first response instead.
      redirect: 'manual',
    });

    const loginRequired = response.headers.get('X-LuCI-Login-Required') === 'yes';
    if (response.status === 403 || loginRequired) return false;

    return response.ok || response.status === 301 || response.status === 302 || response.status === 303 || response.status === 307 || response.status === 308;
  } catch {
    return false;
  }
}

/**
 * @returns {Promise<void>}
 */
export async function logout() {
  if (demoMode) {
    demoLogout();
    return;
  }

  try {
    await fetch('/cgi-bin/luci/admin/logout', {
      credentials: 'same-origin',
      redirect: 'follow',
    });
  } catch {
    // If the network fails, clear the local state anyway.
  }
}
