// @ts-check

import { demoCall, demoMode } from './demo.js';

export const RPC_PATH = '/cgi-bin/luci/admin/ubus';

/**
 * The ucode dispatcher replaces this SID with the one from the session cookie.
 * The SPA never sees the real SID, which is also HttpOnly.
 */
const NULL_SID = '00000000000000000000000000000000';
const TIMEOUT_MS = 20_000;
const LONG_TIMEOUT_MS = 130_000;

/**
 * @typedef {object} RpcCall
 * @property {string} object
 * @property {string} method
 * @property {Record<string, unknown>} [params]
 */

export class RpcError extends Error {
  /**
   * @param {number} code
   * @param {string} message
   * @param {string} [object]
   * @param {string} [method]
   */
  constructor(code, message, object, method) {
    super(message);
    this.name = 'RpcError';
    this.code = code;
    this.object = object;
    this.method = method;
  }
}

let nextId = 0;

/**
 * @param {string} url
 * @param {unknown} body
 * @param {number} [timeoutMs]
 * @returns {Promise<unknown>}
 */
async function post(url, body, timeoutMs = TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new RpcError(response.status, `El router respondió HTTP ${response.status}`);
    }

    const text = await response.text();

    try {
      return JSON.parse(text);
    } catch {
      throw new RpcError(-32700, 'Respuesta inválida del router');
    }
  } finally {
    clearTimeout(timer);
  }
}

/**
 * @template T
 * @param {any} reply
 * @param {RpcCall} call
 * @returns {T}
 */
function parse(reply, call) {
  if (reply?.error) {
    throw new RpcError(
      reply.error.code ?? -1,
      reply.error.message ?? 'Error RPC',
      call.object,
      call.method,
    );
  }

  const result = reply?.result;

  if (!Array.isArray(result) || result.length === 0) {
    throw new RpcError(-1, 'Respuesta RPC vacía', call.object, call.method);
  }

  const [code, data] = result;

  if (code !== 0) {
    throw new RpcError(
      code,
      typeof data === 'string' ? data : 'Error RPC',
      call.object,
      call.method,
    );
  }

  return /** @type {T} */ (data);
}

/**
 * @template T
 * @param {string} object
 * @param {string} method
 * @param {Record<string, unknown>} [params]
 * @param {number} [timeoutMs] Long operations such as package installs.
 * @returns {Promise<T>}
 */
export async function call(object, method, params = {}, timeoutMs = TIMEOUT_MS) {
  if (demoMode) return demoCall(object, method, params);

  /** @type {RpcCall} */
  const entry = { object, method, params };
  const reply = await post(
    RPC_PATH,
    {
      jsonrpc: '2.0',
      id: ++nextId,
      method: 'call',
      params: [NULL_SID, object, method, params],
    },
    timeoutMs,
  );

  return parse(reply, entry);
}

/**
 * The package manager can spend minutes downloading and unpacking. rpcd's own
 * exec limit is 120s, so allow it to answer before the browser gives up.
 *
 * @template T
 * @param {string} object
 * @param {string} method
 * @param {Record<string, unknown>} params
 * @returns {Promise<T>}
 */
export function callLong(object, method, params = {}) {
  return call(object, method, params, LONG_TIMEOUT_MS);
}

/**
 * Multiple calls in one request.
 *
 * @template {unknown[]} T
 * @param {RpcCall[]} calls
 * @returns {Promise<T>}
 */
export async function batch(calls) {
  if (calls.length === 0) return /** @type {T} */ (/** @type {unknown} */ ([]));

  if (demoMode) {
    return /** @type {T} */ (
      await Promise.all(
        calls.map((entry) => demoCall(entry.object, entry.method, entry.params ?? {})),
      )
    );
  }

  const path = calls.map((entry) => `${entry.object}.${entry.method}`).join(';');
  const body = calls.map((entry) => ({
    jsonrpc: '2.0',
    id: ++nextId,
    method: 'call',
    params: [NULL_SID, entry.object, entry.method, entry.params ?? {}],
  }));

  const reply = await post(`${RPC_PATH}/${path}`, body);

  if (!Array.isArray(reply)) {
    throw new RpcError(-1, 'Respuesta por lotes inválida');
  }

  return /** @type {T} */ (reply.map((item, index) => parse(item, calls[index])));
}
