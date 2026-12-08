# Agent rules: sensitive data

These rules are mandatory for any agent working on mana.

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

mana fixes only these WireGuard values that do not exist in the router yet:

- Peer DNS `10.8.0.1` in `src/lib/wireguard.js` (`WG_CLIENT_DNS`). Every peer
  uses the tunnel address as DNS; it is included in the generated client config
  and QR and is intentionally not editable.
- Interface name `wg0` and interface address `10.8.0.1/24`, shown in the
  create-interface form. Both are hardcoded, read-only and non-copyable,
  matching the tunnel used by the guide.

The WireGuard interface **listen port is not hardcoded**. Generate a random
port in the `53300`–`53399` range (near the guide's `53319`) at runtime when the
create-interface form is shown, and send that value to UCI. The field is
read-only and cannot be copied, like the address. If the range changes, update
this document and `randomListenPort()` in `src/routes/wireguard.js`.

Everything else must come from UCI/ubus. Editable form defaults and fallbacks
(for example the DDNS provider fallback) are allowed only when they prefill a
field the user can change; they must never be silently forced into the router.
If a router value is missing, show empty or unavailable instead of inventing
one.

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

2. Audit the working tree and staged files:

   ```sh
   git status --short
   git diff --cached
   git grep -InE "([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}|([0-9]{1,3}\\.){3}[0-9]{1,3}"
   ```

   Classify every match: documentation range, random demo value, or real data.
   Remove anything real.

3. Confirm `.env` is not staged:

   ```sh
   git diff --cached --name-only | grep -E '(^|/)\\.env$' && echo "STOP"
   ```

4. Rebuild `demo/` after changing app data and verify two demo loads produce
   different values.

## If sensitive data is committed

- Do not leave it in history. Rewrite the affected history before pushing.
- Rotate any exposed password, token or key immediately.
- Report exactly what was exposed and where.
