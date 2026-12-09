/**
 * Minimal static server for mana.
 *
 * - Serves the app as plain ES modules: no bundler, no build step.
 * - Optionally proxies /cgi-bin/luci to a real router for local development.
 * - Never compiles anything.
 */

import { createServer, request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const staticRoot = join(repoRoot, 'src');
// Port 0 asks the OS for a free ephemeral port, so every `npm run mana` gets a
// different one. Set PORT to pin a specific port.
const port = process.env.PORT ? Number(process.env.PORT) : 0;
const host = process.env.HOST ?? '127.0.0.1';
const openDemo = process.argv.includes('--demo');

/**
 * @param {string} key
 * @returns {string | undefined}
 */
function readDotEnv(key) {
  try {
    const text = readFileSync(join(repoRoot, '.env'), 'utf8');

    for (const line of text.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
      if (!match) continue;
      if (match[1] === key) return match[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  } catch {
    /* .env is optional */
  }

  return undefined;
}

const configuredTarget = process.env.LUCI_TARGET ?? readDotEnv('LUCI_TARGET');
// OpenWrt's factory LAN address. Override with LUCI_TARGET in .env or the
// environment when the router uses a different address.
const target = configuredTarget ?? 'http://192.168.1.1';

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
};

/**
 * @param {import('node:http').IncomingMessage} request
 * @param {import('node:http').ServerResponse} response
 * @param {URL} url
 * @returns {void}
 */
function proxyLuci(request, response, url) {
  if (!target) {
    response.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
    response.end(
      'No LUCI_TARGET configured. Add LUCI_TARGET=http://<router-ip> to .env or use ?demo=1.',
    );
    return;
  }

  const upstream = new URL(url.pathname + url.search, target);
  const requestModule = upstream.protocol === 'https:' ? httpsRequest : httpRequest;
  const headers = { ...request.headers, host: upstream.host };

  // Keep the proxy simple: ask the router for uncompressed bodies.
  delete headers['accept-encoding'];

  const upstreamRequest = requestModule(
    {
      hostname: upstream.hostname,
      port: upstream.port || (upstream.protocol === 'https:' ? 443 : 80),
      path: upstream.pathname + upstream.search,
      method: request.method,
      headers,
    },
    (upstreamResponse) => {
      response.writeHead(upstreamResponse.statusCode ?? 502, upstreamResponse.headers);
      upstreamResponse.pipe(response);
    },
  );

  upstreamRequest.on('error', (error) => {
    if (!response.headersSent) {
      response.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
    }
    response.end(`Proxy error: ${error.message}`);
  });

  request.pipe(upstreamRequest);
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', 'http://127.0.0.1');

  if (url.pathname === '/router-config.js') {
    const routerHost = target ? new URL(target).hostname : '';
    response.writeHead(200, {
      'content-type': 'text/javascript; charset=utf-8',
      'cache-control': 'no-store',
    });
    response.end(
      `globalThis.MANA_ROUTER_HOST = ${JSON.stringify(routerHost)};\n`,
    );
    return;
  }

  if (url.pathname.startsWith('/cgi-bin/luci')) {
    proxyLuci(request, response, url);
    return;
  }

  const relative =
    url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
  const file = normalize(join(staticRoot, relative));

  if (!file.startsWith(staticRoot.endsWith(sep) ? staticRoot : staticRoot + sep)) {
    response.writeHead(403);
    response.end('Forbidden');
    return;
  }

  try {
    const body = await readFile(file);
    response.writeHead(200, {
      'content-type': types[extname(file)] ?? 'application/octet-stream',
      'cache-control': 'no-store',
    });
    response.end(body);
  } catch {
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    response.end('Not found');
  }
});

server.on('error', (error) => {
  if (error && error.code === 'EADDRINUSE') {
    console.error(
      `Port ${port} is already in use. Run with PORT=<free port> npm run mana, or omit PORT to let mana pick a free one.`,
    );
    process.exit(1);
  }
  throw error;
});

/**
 * Openers to try, in order. The first one that spawns is used.
 * @returns {Array<[string, string[]]>}
 */
function browserOpeners() {
  if (process.platform === 'darwin') return [['open', []]];
  if (process.platform === 'win32') return [['cmd', ['/c', 'start', '']]];

  /** @type {Array<[string, string[]]>} */
  const openers = [];
  const browser = (process.env.BROWSER ?? '').trim();

  if (browser) openers.push([browser.split(/\s+/)[0], browser.split(/\s+/).slice(1)]);
  openers.push(['xdg-open', []]);
  openers.push(['gio', ['open']]);
  openers.push(['sensible-browser', []]);
  // Toolbx / Flatpak containers: ask the host session to open the URL.
  openers.push(['flatpak-spawn', ['--host', 'xdg-open']]);
  openers.push(['flatpak-spawn', ['--host', 'gio', 'open']]);

  return openers;
}

/**
 * Open a URL in the user's default browser. Best effort: it reports what it
 * tried and falls back to the next opener when one is missing or fails.
 * @param {string} url
 * @returns {void}
 */
function openBrowser(url) {
  if (process.env.MANA_NO_OPEN === '1') return;

  if (
    process.platform === 'linux' &&
    !process.env.DISPLAY &&
    !process.env.WAYLAND_DISPLAY
  ) {
    console.warn(
      `mana: no graphical session (DISPLAY/WAYLAND_DISPLAY unset). Open ${url} manually.`,
    );
    return;
  }

  const openers = browserOpeners();

  /** @param {number} index */
  const attempt = (index) => {
    if (index >= openers.length) {
      console.warn(
        `mana: no browser opener worked. Open ${url} manually or set BROWSER="<command>".`,
      );
      return;
    }

    const [command, baseArgs] = openers[index];
    const args = [...baseArgs, url];
    let child;

    try {
      child = spawn(command, args, {
        stdio: ['ignore', 'ignore', 'inherit'],
        detached: true,
      });
    } catch {
      attempt(index + 1);
      return;
    }

    let spawned = false;

    child.once('spawn', () => {
      spawned = true;
      child.unref();
      console.log(`mana: opening ${url} with ${command}`);
    });

    child.once('error', (error) => {
      if (spawned) return;
      const reason =
        error && 'code' in error ? String(error.code) : error.message;
      console.warn(`mana: ${command} not available (${reason}).`);
      attempt(index + 1);
    });

    child.once('exit', (code) => {
      if (!spawned || code === 0) return;
      console.warn(
        `mana: ${command} exited with code ${code}; trying another opener.`,
      );
      attempt(index + 1);
    });
  };

  attempt(0);
}

server.listen(port, host, () => {
  const address = server.address();
  const boundPort =
    typeof address === 'object' && address ? address.port : port;
  const openHost = host === '0.0.0.0' ? '127.0.0.1' : host;
  const base = `http://${openHost}:${boundPort}/`;
  const demo = `${base}?demo=1`;

  console.log(`mana: ${base}`);
  console.log(`Demo: ${demo}`);
  console.log(
    `LuCI proxy: ${target}${configuredTarget ? '' : ' (default; set LUCI_TARGET in .env to override)'}`,
  );

  openBrowser(openDemo ? demo : base);
});
