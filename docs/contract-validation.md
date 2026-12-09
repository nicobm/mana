# Contract validation (phase 1)

Date: 2026-12-08

Target: `http://<router-ip>` (TP-Link ER605 v2, OpenWrt 25.12.6).

LuCI assets: `v=26.339.72443~397a3fe` (LuCI versioning is independent of
OpenWrt).

Reference source: a LuCI checkout (set `LUCI_SRC`; local default `~/Proyectos/luci`),
`modules/luci-base/ucode/dispatcher.uc` and
`modules/luci-base/ucode/controller/admin/index.uc`.

## Verified without a session

| Check | Result |
| --- | --- |
| `GET /cgi-bin/luci/` without a cookie | `403 Forbidden` + `X-LuCI-Login-Required: yes` |
| `POST /cgi-bin/luci/admin/ubus` without a cookie | `{"error":{"code":-32002,"message":"Access denied"}}` |
| `GET /cgi-bin/luci/admin/translations/es` | `200`, body `window.TR={};` |

Conclusion: the router matches the documented contract for an absent session.

## Pending authenticated validation

`npm run validate` with `LUCI_USER`/`LUCI_PASS` in the environment:

- login `POST /cgi-bin/luci/` with `luci_username`/`luci_password`;
- `302` + `Set-Cookie: sysauth_http=<sid>; path=/cgi-bin/luci; SameSite=strict; HttpOnly`;
- `session.get` returning `values.username`;
- `uci.get` of `system`;
- batch `system.board;system.info;network.interface.dump`;
- logout and session invalidation.

## Verified from the LuCI source (not yet executed against the router)

- JSON-RPC endpoint: `POST /cgi-bin/luci/admin/ubus`;
- batch: array body plus a `object.method;object.method` path;
- login: form POST to `/cgi-bin/luci/`;
- logout: `GET /cgi-bin/luci/admin/logout`;
- translation catalog: `GET /cgi-bin/luci/admin/translations/<lang>`;
- apply with rollback: `POST /cgi-bin/luci/admin/uci/apply_rollback` (not used by
  mana, which is read-only);
- confirm: `POST /cgi-bin/luci/admin/uci/confirm` (not used by mana);
- discard: `POST /cgi-bin/luci/admin/uci/revert` (not used by mana);
- UCI changes: ubus `uci.changes` (not used by mana).

## Findings and notes

- `translations/es` returns an empty catalog: the router does not have the
  Spanish language package installed. `mana` does not depend on `window.TR` for
  its own strings; it ships its own ES/EN dictionary and falls back to English.
- The LuCI batch endpoint builds a URL from the methods, but `action_ubus`
  ignores the path: the array body defines the calls. The path is kept to match
  `rpc.js`.
- The cookie is `HttpOnly` and its path is `/cgi-bin/luci`; the JS never reads
  it, and the browser sends it with every POST to `/cgi-bin/luci/admin/ubus`.
- `session.get` may not be exposed by ACL for non-root users. The fallback is an
  authenticated `uci.get` (`luci` config); `-32002` from both means no session.
- `-32002` also means "method not allowed", not only "session expired". Use a
  known-allowed call to distinguish the two.
- Apply/confirm uses the LuCI controller token flow, not a blind ubus
  `uci.apply`, so the 90 s rollback and confirmation match LuCI.
