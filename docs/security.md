# Security notes

This is a source-level audit, not a formal security certification. Test mana
against your router before exposing it.

## Provenance

- No code, assets, CSS or screenshots from `bidhata/untangled` or
  `ipankajkumar93/flux` are included in this repository.
- Those repositories were read only as visual/product references. Their live
  demos were not opened or executed.
- The visual language and all source code in `mana` were written here.
- VanJS is vendored from the official npm package `vanjs-core@1.6.2` (MIT).
- Pico CSS is vendored from `@picocss/pico@2.1.1` (MIT, `src/vendor/PICO-LICENSE`).
  - Tarball SHA-1: `e8fbfa2682c5964ce159d3ebb6129c1d7c69965e`
  - Vendored file SHA-1: `c5663bab38a0e4e603e99b4158484903f097b44b`
  - License: `src/vendor/LICENSE`

## Dependencies

- Runtime npm dependencies: **none**. VanJS is vendored, not installed.
- Dev dependency: `typescript` only (type checking, `npm run check`).
- `agent_tools/experiments/vanjs` is the original VanJS spike. It is not deployed.
- No CDNs, web fonts, analytics, telemetry or third-party scripts.

## Network behavior

- The app talks only to same-origin LuCI endpoints:
  - `/cgi-bin/luci/` (login form)
  - `/cgi-bin/luci/admin/ubus` (read-only JSON-RPC)
  - `/cgi-bin/luci/admin/logout`
- It never calls the apply/confirm/revert controller, the package manager,
  `firstboot`, ttyd or any endpoint that changes the router.
- The local dev server (`serve.mjs`) binds to `127.0.0.1` and optionally proxies
  `/cgi-bin/luci` to `LUCI_TARGET`. It has a path-traversal guard.
- No `eval`, `new Function`, `WebSocket`, `Worker`, `importScripts`,
  `XMLHttpRequest`, `child_process` or remote imports in the active code.
- The only `innerHTML` use is static SVG icon markup in `src/components/icons.js`.
  User/router data is rendered with DOM text nodes.

## Auth and secrets

- Login uses LuCI's form POST; the session cookie is `HttpOnly`.
- The router password is not stored by the app. The password field lives in
  memory for the login request only.
- `agent_tools/scripts/validate-contract.mjs` reads credentials from `.env` (gitignored) or
  the environment. It does not print the password or the session cookie value.
- Demo data is fictional and local (`?demo=1`).

## Changes and rollback

- mana is read-only except for client display aliases. There is no Apply bar,
  no general-purpose UCI form and no rollback flow to protect.
- Client aliases are written to `/etc/config/mana` and keyed by MAC address.
  `src/lib/aliases.js` is the only file allowed to call `uci.set`, `uci.add`,
  `uci.commit`, `uci.apply` or `uci.confirm`, and only for that config.
- The only other router write is the LuCI login form POST. Logout is a GET to
  `/cgi-bin/luci/admin/logout`.
- The contract test scans the active JavaScript and fails on any mutating call
  outside `src/lib/aliases.js`, including `uci.set/add/delete/apply`, `rc.init`,
  `system.reboot`, `file.exec/write`, `setPassword`, ttyd or
  firmware/package-install calls.

## Browser hardening

- `src/index.html` sets a Content-Security-Policy:
  - `default-src 'self'`, `script-src 'self'` (no inline scripts)
  - `style-src 'self' 'unsafe-inline'` (VanJS uses inline style attributes)
  - `connect-src 'self'`, `img-src 'self' data:`, `object-src 'none'`
- The initial theme script is external: `theme-init.js`.
- `referrer` is `no-referrer`.

## Deployment

Only copy the active app:

```sh
scp -r src/* root@<router-ip>:/www/mana/
```

Do not copy `demo/`, `agent_tools/`, `node_modules/`, `.env`,
`docs/`, `agent_tools/` or `serve.mjs` to the router.

## Known gaps

- The pages read the most useful UCI fields but not every advanced option. If a
  field is not shown, use classic LuCI.
- Password changes, firmware flashing, reboot, package installation and the web
  terminal are intentionally out of scope. Use classic LuCI or SSH for them.
- The read-only pages depend on the LuCI status helpers of each package. When a
  helper is missing, the page falls back to the UCI configuration and shows `—`
  for live values instead of inventing them.
