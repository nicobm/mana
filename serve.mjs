/**
 * Minimal static server for mana.
 *
 * - Serves the app as plain ES modules: no bundler, no build step.
 * - Optionally proxies /cgi-bin/luci to a real router for local development.
 * - Never compiles anything.
 */

import { createServer, request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const staticRoot = join(repoRoot, 'src');
// Port 0 asks the OS for a free ephemeral port, so every `npm run dev` gets a
// different one. Set PORT to pin a specific port.
const port = process.env.PORT ? Number(process.env.PORT) : 0;
const host = process.env.HOST ?? '127.0.0.1';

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
      `Port ${port} is already in use. Run with PORT=<free port> npm run dev, or omit PORT to let mana pick a free one.`,
    );
    process.exit(1);
  }
  throw error;
});

server.listen(port, host, () => {
  const address = server.address();
  const boundPort =
    typeof address === 'object' && address ? address.port : port;

  console.log(`mana: http://${host}:${boundPort}/`);
  console.log(`Demo: http://${host}:${boundPort}/?demo=1`);
  console.log(
    `LuCI proxy: ${target}${configuredTarget ? '' : ' (default; set LUCI_TARGET in .env to override)'}`,
  );
});
