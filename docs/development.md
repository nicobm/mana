# Development, deployment and demo

Technical documentation for mana. For the user-facing guide, see
[`../README.md`](../README.md). For mandatory agent rules about sensitive
data, see [`../AGENTS.md`](../AGENTS.md).

## Stack

- **VanJS 1.6.2** + native ES modules.
- **Pico CSS 2.1.1** (classless, MIT) as a vendored base under `src/vendor/`.
- No bundler, no runtime npm dependencies.
- Static files served by uhttpd (or any static server).
- Read-only LuCI ubus JSON-RPC and login endpoints.
- Hash routing, so the server needs no SPA fallback.

The active app lives under `src/`.

## Structure

```text
src/index.html      app shell + CSP
src/theme-init.js   pre-CSS theme selection (no inline script)
src/app.js          boot, session, routes, configurable heartbeat
src/lib/            rpc, auth, i18n, theme, aliases, read-only readers,
                    formatters and demo data
src/components/     shell, login, icons, topology, charts, refresh control
src/routes/         overview, system log, ddns, doh, wireguard, adblock,
                    chrony, network DNS and firewall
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
npm run mana
```

- The normal way to run mana: `npm run mana` opens the app in your default
  browser at <http://127.0.0.1:5173/>. mana listens on 5173 by default so
  browser-local aliases keep the same origin between runs. The URL is also
  printed. Set `MANA_NO_OPEN=1` to skip opening the browser (headless or
  remote shells). The proxy target defaults to `http://192.168.1.1`; run with
  `LUCI_TARGET=http://<router-ip>` only if the router uses another address. The
  router needs only stock LuCI.
- Bind to the LAN with `HOST=0.0.0.0 npm run mana` to open mana from another
  device.
- To use another port, run `PORT=<port> npm run mana`; `PORT=0` picks a random
  free port.
- Demo: `npm run manademo` opens mana in demo mode with synthetic data (zero
  router requests). You can also add `?demo=1` to any printed URL.
- If `xdg-open` is missing (containers, Toolbx, Flatpak sessions), set
  `BROWSER` to the command that opens your browser, for example
  `BROWSER="flatpak run <app-id>" npm run mana`. mana also tries
  `flatpak-spawn --host xdg-open` to reach the host session.
- Type check: `npm run check` (TypeScript + JSDoc, no emit).
- Contract validator: `LUCI_USER=root LUCI_PASS=... npm run validate`.

The dev server (`serve.js`) binds to `127.0.0.1` and only proxies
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
- The read-only contract: no `uci.set/add/delete/apply`, `rc.init`,
  `system.reboot`, `file.exec/write`, `setPassword`, ttyd, firmware or package
  install calls in the active source.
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

Do not copy `demo/`, `agent_tools/`, `node_modules/`, `docs/` or `serve.js`
to the router.

## Demo and GitHub Pages

The public demo is a generated, self-contained copy of the real app. It never
talks to a router.

```sh
npm run demo:build
npm run demo:serve   # http://127.0.0.1:5175/
```

`npm run manademo` instead starts the live app in demo mode (served from
`src/`, no router requests).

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

- Overview with router info, LAN/WAN/WireGuard topology, clients, interfaces,
  and CPU/memory/WAN charts.
- System Log with severity labels, search, severity filter and configurable
  refresh (1 s minimum).
- Dynamic DNS, HTTPS-DNS-Proxy, WireGuard peers/QR, AdBlock, Chrony sources,
  DNS forwards and Firewall zones/rules/forwarding/offloading.
- Overview clients support one local-only exception: a display alias stored by
  MAC in this browser's `localStorage`, never on the router.
- All other pages are read-only. There is no UCI write, staged changes,
  Apply/Discard bar, package install/remove, firmware flashing, reboot, password
  form or terminal. Use classic LuCI or SSH for those operations.
- Demo data starts like a fresh OpenWrt install and remains synthetic.

