#!/usr/bin/env node
/**
 * Validate the LuCI contract used by mana against a real router:
 * form login, session, uci.get, batch and logout.
 *
 * Usage:
 *   LUCI_TARGET=http://<router-ip> LUCI_USER=root LUCI_PASS=... \
 *     node agent_tools/scripts/validate-contract.mjs
 *
 * It also reads .env if present. No dependencies.
 */

import { readFileSync } from 'node:fs';

const NULL_SID = '00000000000000000000000000000000';

function loadDotEnv() {
  try {
    const text = readFileSync(new URL('../../.env', import.meta.url), 'utf8');

    for (const line of text.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
      if (!match) continue;

      const value = match[2].replace(/^(['"])(.*)\1$/, '$2');
      process.env[match[1]] ??= value;
    }
  } catch {
    // .env is optional.
  }
}

loadDotEnv();

const target = (process.env.LUCI_TARGET ?? '').replace(/\/+$/, '');
const user = process.env.LUCI_USER ?? '';
const pass = process.env.LUCI_PASS ?? '';

if (!target || !user || !pass) {
  console.error(
    'Set LUCI_TARGET, LUCI_USER and LUCI_PASS in .env or the environment (see .env.example).',
  );
  process.exit(2);
}

const results = [];
let cookie = '';

function record(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

async function rpc(object, method, params = {}) {
  const response = await fetch(`${target}/cgi-bin/luci/admin/ubus`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'call',
      params: [NULL_SID, object, method, params],
    }),
    redirect: 'manual',
  });

  const text = await response.text();
  let json;

  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`HTTP ${response.status}: ${text.slice(0, 120)}`);
  }

  return { response, json };
}

async function main() {
  console.log(`Target: ${target}\n`);

  // 1. Without a session, LuCI asks for login.
  const anonymous = await fetch(`${target}/cgi-bin/luci/`, { redirect: 'manual' });
  record(
    'without a session, /cgi-bin/luci/ returns 403',
    anonymous.status === 403,
    `HTTP ${anonymous.status}`,
  );
  record(
    'without a session, X-LuCI-Login-Required: yes',
    anonymous.headers.get('x-luci-login-required') === 'yes',
    `header=${anonymous.headers.get('x-luci-login-required')}`,
  );

  // 2. Without a session, ubus returns -32002.
  const anonymousRpc = await rpc('uci', 'get', { config: 'system' });
  record(
    'without a session, ubus returns -32002',
    anonymousRpc.json?.error?.code === -32002,
    JSON.stringify(anonymousRpc.json?.error ?? anonymousRpc.json),
  );

  if (!user || !pass) {
    console.log('\nNo LUCI_USER/LUCI_PASS: skipping authenticated checks.');
    finish();
    return;
  }

  // 3. Form login.
  const login = await fetch(`${target}/cgi-bin/luci/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ luci_username: user, luci_password: pass }),
    redirect: 'manual',
  });

  const setCookie = login.headers.getSetCookie?.() ?? [];
  const authCookie = setCookie.find((value) => /^sysauth_(http|https)=/.test(value));
  cookie = authCookie?.split(';')[0] ?? '';

  record(
    'login returns 302 with a session cookie',
    (login.status === 302 || login.status === 303) && cookie !== '',
    `HTTP ${login.status}, cookies=${setCookie.length}`,
  );

  if (!cookie) {
    console.log(`\nLogin body (first 200 bytes): ${(await login.text()).slice(0, 200)}`);
    finish();
    return;
  }

  const cookiePath = authCookie?.match(/path=([^;]+)/i)?.[1] ?? '?';
  record(
    'cookie path is /cgi-bin/luci',
    /path=\/cgi-bin\/luci\/?(;|$)/i.test(authCookie ?? ''),
    `path=${cookiePath} (session id redacted)`,
  );

  // 4. session.get.
  try {
    const session = await rpc('session', 'get');
    const values = session.json?.result?.[1]?.values;
    record(
      'session.get returns a username',
      session.json?.result?.[0] === 0 && typeof values?.username === 'string',
      `result=${JSON.stringify(session.json?.result?.[0])} username=${values?.username ?? '?'}`,
    );
  } catch (error) {
    record('session.get returns a username', false, String(error));
  }

  // 5. uci.get.
  try {
    const uci = await rpc('uci', 'get', { config: 'system' });
    record(
      'uci.get system returns 0',
      uci.json?.result?.[0] === 0 && typeof uci.json?.result?.[1] === 'object',
      `code=${uci.json?.result?.[0]}`,
    );
  } catch (error) {
    record('uci.get system returns 0', false, String(error));
  }

  // 6. Batch with the path format used by LuCI rpc.js.
  try {
    const path = 'system.board;system.info;network.interface.dump';
    const calls = [
      { jsonrpc: '2.0', id: 1, method: 'call', params: [NULL_SID, 'system', 'board', {}] },
      { jsonrpc: '2.0', id: 2, method: 'call', params: [NULL_SID, 'system', 'info', {}] },
      {
        jsonrpc: '2.0',
        id: 3,
        method: 'call',
        params: [NULL_SID, 'network.interface', 'dump', {}],
      },
    ];

    const response = await fetch(`${target}/cgi-bin/luci/admin/ubus/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify(calls),
      redirect: 'manual',
    });
    const json = await response.json();
    const ok =
      Array.isArray(json) &&
      json.length === 3 &&
      json.every((item) => item?.result?.[0] === 0);

    record(
      'batch system.board;system.info;network.interface.dump',
      ok,
      Array.isArray(json)
        ? json.map((item) => item?.result?.[0]).join(', ')
        : JSON.stringify(json).slice(0, 120),
    );

    if (ok) {
      console.log(
        `     board: ${json[0].result[1]?.model ?? '?'} / ${json[0].result[1]?.hostname ?? '?'}`,
      );
      console.log(`     interfaces: ${json[2].result[1]?.interface?.length ?? '?'}`);
    }
  } catch (error) {
    record('batch system.board;system.info;network.interface.dump', false, String(error));
  }

  // 7. Logout invalidates the session.
  try {
    await fetch(`${target}/cgi-bin/luci/admin/logout`, {
      headers: { Cookie: cookie },
      redirect: 'manual',
    });
    const after = await rpc('uci', 'get', { config: 'system' });
    record(
      'logout invalidates the session',
      after.json?.error?.code === -32002,
      JSON.stringify(after.json?.error ?? after.json?.result),
    );
  } catch (error) {
    record('logout invalidates the session', false, String(error));
  }

  finish();
}

function finish() {
  const failed = results.filter((result) => !result.ok).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed`);
  process.exitCode = failed === 0 ? 0 : 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
