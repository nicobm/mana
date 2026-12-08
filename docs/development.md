# Development, deployment and demo

Technical documentation for mana. For the user-facing guide, see
[`../README.md`](../README.md). For mandatory agent rules about sensitive
data, see [`../AGENTS.md`](../AGENTS.md).

## Stack

- **VanJS 1.6.2** + native ES modules.
- **Pico CSS 2.1.1** (classless, MIT) as a vendored base under `src/vendor/`.
- No bundler, no runtime npm dependencies.
- Static files served by uhttpd (or any static server).
- LuCI ubus JSON-RPC, login and apply/rollback endpoints.
- Hash routing, so the server needs no SPA fallback.

The active app lives under `src/`.

## Structure

```text
src/index.html      app shell + CSP
src/theme-init.js   pre-CSS theme selection (no inline script)
src/app.js          boot, session, routes, 4 s heartbeat
src/lib/            rpc, auth, i18n, theme, aliases, services, changes
src/components/     shell, login, icons, topology, service pages, changes bar
src/routes/         overview, ddns, doh, wireguard, adblock, chrony, dns,
                    firewall, admin, flash, reboot, ssh
src/vendor/van.js   VanJS 1.6.2 (MIT, vendored and checksummed)
demo/               generated static demo for GitHub Pages
agent_tools/scripts/ demo build/server and LuCI contract validator
agent_tools/        offline Python contract tests
agent_tools/experiments/  original VanJS spike (not deployed)
docs/               contract validation, feature matrix, security
```

## Local development

```sh
npm install
npm run dev
```

- The normal way to run mana: `npm run dev`, then open the URL it prints (for
  example <http://127.0.0.1:54321/>). The port is random on every run. The
  default proxy target is `http://192.168.1.1`; put
  `LUCI_TARGET=http://<router-ip>` in `.env` only if the router uses another
  address. The router needs only stock LuCI.
- Bind to the LAN with `HOST=0.0.0.0 npm run dev` to open mana from another
  device.
- To pin a port, run `PORT=5173 npm run dev`.
- Demo with the dev proxy: add `?demo=1` to the printed URL — fake ER605, zero
  router requests.
- Type check: `npm run check` (TypeScript + JSDoc, no emit).
- Contract validator: `npm run validate` (needs `LUCI_USER`/`LUCI_PASS` in
  `.env`).

The dev server (`serve.mjs`) binds to `127.0.0.1` and only proxies
`/cgi-bin/luci`.

## Tests

```sh
python3 -m unittest discover -s agent_tools -v
# or
npm test
```

The Python tests never contact a router. They check:

- `node --check` for every active JavaScript file.
- `npm run check`.
- Every literal `t('key')` exists in English and Spanish.
- UCI option names against the LuCI checkout (`LUCI_SRC`, default
  `~/Proyectos/luci`).
- The generated `demo/` matches the app and forces demo mode.
- No inline scripts; the CSP keeps `script-src 'self'`.

## Optional: deploy to the router

```sh
scp -r src/* root@<router-ip>:/www/mana/
```

Persist after sysupgrade:

```sh
echo /www/mana >> /etc/sysupgrade.conf
```

Do not copy `demo/`, `agent_tools/`, `node_modules/`, `.env`,
`docs/`, `agent_tools/` or `serve.mjs` to the router.

## Demo and GitHub Pages

The public demo is a generated, self-contained copy of the real app. It never
talks to a router.

```sh
npm run demo:build
npm run demo:serve   # http://127.0.0.1:5175/
```

Publish the **`demo/` directory as the site root** with the included workflow
(`.github/workflows/pages.yml`):

1. Push to `main`.
2. Open **Settings → Pages → Build and deployment**.
3. Set **Source** to **GitHub Actions**.
4. Run **Deploy demo to GitHub Pages**, or push to `main`.

The result is `https://<user>.github.io/<repo>/`. The workflow builds `demo/`,
runs the checks and uploads `demo/` as the Pages artifact.

The build also writes a root `index.html` and `.nojekyll`: a branch deployment
of **main / (root)** therefore opens the demo from `./demo/`, even though
GitHub only offers `/` or `/docs` as branch folders. Actions remains the
cleanest way to publish `demo/` directly as the site root.

`demo/` is generated: edit the root app and run `npm run demo:build` again.
The workflow rebuilds it on every deploy; the committed copy is for local
preview and for browsing the repository.

## Status

- Overview, clients/topology, aliases, DDNS, HTTPS-DNS-Proxy instances and
  provider selection, WireGuard interface/peers/QR, AdBlock lists and
  Force Router DNS, Chrony sources and sysntpd, DNS forwards, Firewall
  zones/rules/forwarding/offloading, Firmware, Reboot, ttyd and Administration.
- Staged UCI changes with the Changes dialog and the global Apply/Discard bar.
- Package install/remove uses `/usr/libexec/package-manager-call` and shows a
  log. When a package disappears, mana keeps the service entry as an install
  shortcut.
- Demo data starts like a fresh OpenWrt install and remains synthetic.

