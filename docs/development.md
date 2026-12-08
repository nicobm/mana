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
src/routes/         overview, interfaces, dns, firewall, system, flash, reboot,
                    wireguard stats, adblock, chrony, ddns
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

- Demo with the dev proxy: <http://127.0.0.1:5173/?demo=1> — fake ER605, zero
  router requests.
- Real local proxy: put `LUCI_TARGET=http://<router-ip>` in `.env`, run
  `npm run dev`, and open <http://127.0.0.1:5173/>.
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

## Deploy to the router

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

Do not use “Deploy from a branch” against the repository root: that publishes
the real app, which tries to reach a router. Branch sources can only serve `/`
or `/docs`; that is why the demo uses Actions instead of a `docs/` copy.

`demo/` is generated: edit the root app and run `npm run demo:build` again.
The workflow rebuilds it on every deploy; the committed copy is for local
preview and for browsing the repository.

## Status

- Working in demo and/or real mode: overview, clients/topology, aliases,
  interfaces, DNS forwards, firewall zones/rules/offloading, system
  clock/NTP/language, WireGuard stats and interface fields, reboot,
  AdBlock-Fast lists/domains/settings, Chrony-NTS sources, DDNS services,
  HTTPS-DNS-Proxy instances and the apply model.
- **HTTPS-DNS-Proxy** has real instance CRUD (`resolver_url`, `bootstrap_dns`,
  listen address/port), plus `force_dns` and the iCloud/Mozilla canary domains.
  The less common global instance defaults, heartbeat and multi-dnsmasq options
  are not exposed yet.
- WireGuard peer creation, keys/PSK per peer, client config/QR and the `vpn`
  zone/rules are still pending.
- Firmware upload/flash and the integrated terminal are partial; the UI says so.
- `ttyd` serves the normal OpenWrt login over HTTP. Installing it starts it on
  LAN port 7681; binding it to WireGuard also manages the `Allow-ttyd` rule.
- Package install/remove uses `/usr/libexec/package-manager-call`. When a
  package disappears, mana keeps the service entry as an install shortcut
  (LuCI hides it and the direct URL 404s) and refreshes the list on page open.

Real service writes still need authenticated validation against the router.
