# Agent rules: sensitive data

These rules are mandatory for any agent working on mana.

## Read-only contract

mana is a **read-only observability panel with one editable exception: client
display aliases**. It displays router data and only persists the MAC → alias
map; it never administers the router.

- Except for the alias map, never add `uci.set`, `uci.add`, `uci.delete`,
  `uci.apply`, `uci.commit`, `uci.changes`, `rc.init`, `system.reboot`,
  `file.exec`, `file.write`, `luci.setPassword`, package-manager calls,
  `firstboot`, ttyd or any other mutating endpoint.
- Never add a form that stages UCI changes, an Apply/Discard bar, an install or
  uninstall control, a reboot button, a firmware upload, a password form or a
  web terminal.
- **Alias exception:** client aliases are stored in `/etc/config/mana`, keyed by
  MAC address, so they survive reloads. Only `src/lib/aliases.js` may call
  `uci.get`, `uci.set`, `uci.add`, `uci.commit`, `uci.apply` or `uci.confirm`,
  and only for the `mana` config with `id` and `alias` options. Never touch any
  other UCI config.
- The only allowed router writes are the LuCI login form POST and the alias map.
  Logout is a GET to `/cgi-bin/luci/admin/logout`.
- New data must come from read-only sources: `uci.get`, `system.board`,
  `system.info`, `network.interface.dump`, `log.read`, `luci-rpc.*`, LuCI
  service status helpers, or `service.list`.
- Apart from the alias exception, if a feature needs to modify the router, do
  not implement it in mana. Document that it belongs to classic LuCI or SSH.
- `npm test` enforces this contract and must keep failing on any mutating RPC
  call outside `src/lib/aliases.js`.
- Do not re-add removed pages: Administration/password, Firmware/flash, Reboot,
  SSH/ttyd, package installation or the global changes system.

## Never hardcode sensitive data

Do not write any of the following into source, demo, tests, docs, fixtures or
commit messages unless it is an explicit, reserved placeholder:

- Real MAC addresses.
- Real IP addresses, LAN subnets, gateways or public IPs.
- Router hostnames, SSIDs, DDNS domains or device names.
- Usernames, passwords, tokens, API keys, private keys or PSKs.
- Personal names, email addresses, phone numbers or physical locations.
- Screenshots or logs that contain any of the above.

Sensitive values must come from the router at runtime through UCI/ubus, or from
an ignored `.env` file for local development.

## Demo data

Demo data must be synthetic and generated at runtime, not copied from a real
installation.

- **All demo data must be fully random on every demo load.** Do not reuse fixed
  values, fixed device lists, fixed names or prebuilt profiles.
- **Generate demo data with functions**, called at runtime: random hostnames,
  subnets, IPs, MACs, client names, peers, keys, tokens, DDNS hosts and traffic
  counters. Never place the generated result as a literal.
- Keep the generators in the demo layer (`src/lib/demo.js` and the service demo
  branches), not in production paths.
- Use composed random names, never fixed lists of real devices.
- MACs must be random and locally administered (`02:...`).
- Use reserved documentation ranges only:
  - IPv4: `192.0.2.0/24`, `198.51.100.0/24`, `203.0.113.0/24`
  - IPv6: `2001:db8::/32`
  - Domains: `example.com`, `example.net`, `example.org`
- Fake credentials must be obviously fake (`demo-token`) and never usable.
- Package defaults that mirror a fresh OpenWrt install (default firewall
  zones/rules, DoH default instances, the Chrony pool, service ports) may be
  fixed; they are product defaults, not user data.

## CSS

- Pico CSS is the base design system. Prefer semantic HTML and Pico classes over
  new custom CSS.
- Add custom CSS only for layout or branding that Pico cannot express.
- When a feature is removed, delete its CSS. Do not leave dead selectors.
- Keep `src/style.css` as small as possible; the custom layer is a last resort,
  not the default.

## Source and demo parity

- Every change under `src/` must be reflected in `demo/`.
- Never edit `demo/` by hand. Run `npm run demo:build` after changing the app.
- Keep `src/` and `demo/` a 1:1 copy except for the generated demo entry files
  (`demo/index.html`, `demo/demo-config.js` and `.nojekyll`).
- Run `npm test` after rebuilding; the demo freshness test fails if they drift.

## Real mode

- The real app must not display demo fallbacks while data is loading.
- Every real page reads from UCI/ubus. If a value is missing, show an empty or
  unavailable state instead of inventing one.
- Demo-only branches must be guarded by `demoMode`.

## Hardcoded values

mana displays values from the router. It does not create interfaces, generate
keys or send configuration.

- The only fixed WireGuard value is the client DNS `10.8.0.1` in
  `src/lib/wireguard.js` (`WG_CLIENT_DNS`). It is included in the read-only
  client config and QR to match the tunnel used by the guide.
- The WireGuard interface name, addresses and listen port are read from UCI.
  They are not generated, edited or hardcoded in a form.

Everything else must come from UCI/ubus or a read-only status helper. If a
router value is missing, show `—`, an empty state or an unavailable state
instead of inventing one.

Do not add another hardcoded configuration value without an explicit request.

## Secrets and local files

- `.env` is gitignored and must never be committed.
- Do not commit `.env.*`, private keys, certificates, session cookies, logs or
  backups.
- Document placeholders in `.env.example` only.

## Before every commit

1. Run the checks:

   ```sh
   npm run check
   npm run demo:build
   npm test
   ```

2. Confirm the read-only contract:

   ```sh
   git grep -nE "call\('(uci|rc|system|file|luci)', *'(set|add|delete|apply|commit|init|reboot|exec|write|setPassword)'|setInitAction|firstboot" -- src ':(exclude)src/lib/aliases.js'
   ```

   There must be no matches outside `aliases.js`. Then review the alias
   exception: it must only touch `config: 'mana'` with `id` and `alias`.

3. Audit the working tree and staged files:

   ```sh
   git status --short
   git diff --cached
   git grep -InE "([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}|([0-9]{1,3}\\.){3}[0-9]{1,3}"
   ```

   Classify every match: documentation range, random demo value, or real data.
   Remove anything real.

4. Confirm `.env` is not staged:

   ```sh
   git diff --cached --name-only | grep -E '(^|/)\\.env$' && echo "STOP"
   ```

5. Rebuild `demo/` after changing app data and verify two demo loads produce
   different values.

## If sensitive data is committed

- Do not leave it in history. Rewrite the affected history before pushing.
- Rotate any exposed password, token or key immediately.
- Report exactly what was exposed and where.
