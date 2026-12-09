# mana

A modern, minimal, **read-only** web panel for OpenWrt routers.

mana replaces the noisy parts of the LuCI interface with a smaller, faster
observability panel. It reads the router through the same LuCI ubus/UCI backend,
never changes router configuration and never opens a terminal. **It never sets
anything with UCI**; the only UCI call is `uci.get`.

> **mana is a monitoring UI, not an administration UI.**
> Every page is read-only. Use classic LuCI or SSH when you need to modify
> anything on the router.

## What read-only means

| Area | mana |
| --- | --- |
| Read router status, interfaces, clients and traffic | **Yes** |
| Read UCI configuration (DoH, WireGuard, DDNS, firewall, etc.) | **Yes** |
| Show live service status, logs and WireGuard handshakes | **Yes** |
| Save client display aliases in this browser | **Yes, local only** |
| Change any UCI option or apply/discard changes | **No** |
| Start, stop, install or remove services and packages | **No** |
| Change the router password | **No** |
| Reboot, flash firmware or factory reset | **No** |
| Open a web terminal or run shell commands | **No** |

There is no Apply bar, no general-purpose config form and no embedded terminal.
The only router write is the LuCI login form POST. Client aliases are stored in
the browser, not on the router.

## Read-only by design

mana only calls read endpoints:

- `uci.get` to read configuration;
- `system.board`, `system.info`, `network.interface.dump`, `log.read`;
- `luci-rpc.getDHCPLeases`, `luci.wireguard.getWgInstances`;
- service status helpers from LuCI apps.

It does **not** call `uci.set`, `uci.add`, `uci.delete`, `uci.apply`,
`uci.commit`, `uci.changes`, `rc.init`, `system.reboot`, `file.exec`,
`luci.setPassword`, the package manager, `firstboot` or ttyd. The contract test
fails if any mutating call appears.

Password changes, firmware flashing, reboot, package installation and the web
terminal were removed on purpose. Use classic LuCI or SSH for those operations.

## Quick start

Requires Node.js 20 or newer. Nothing is installed on the router.

```sh
git clone https://github.com/nicobm/mana.git
cd mana
npm run mana
```

`npm install` is not needed to run mana; it only installs TypeScript for
`npm run check` and the tests.

`npm run mana` opens the app in your default browser at
<http://127.0.0.1:5173/>. mana listens on port 5173 by default, so
browser-local aliases stay on the same origin between runs. The URL is also
printed in the terminal. Sign in with the OpenWrt credentials. mana proxies to
OpenWrt's default `http://192.168.1.1`; if your router uses another address, run
`LUCI_TARGET=http://<router-ip> npm run mana`.

For the static demo, run `npm run manademo` (or add `?demo=1` to the URL).

## Run mana from your computer

mana is a static app. The intended way to use it is to run it from your computer
and let it talk to the router through the local proxy; the router only needs its
stock LuCI backend.

The local server serves mana and proxies `/cgi-bin/luci` to the router. The
router does **not** need mana installed, and the browser session/cookies are
forwarded to it.

mana proxies to OpenWrt's default `192.168.1.1`. If your router uses another
address, run it with `LUCI_TARGET`:

```sh
LUCI_TARGET=http://<router-ip> npm run mana
```

mana listens on port 5173 by default and prints the exact URL (for example
`mana: http://127.0.0.1:5173/`). If the port is busy, stop the other process
or run `PORT=<free port> npm run mana`; `PORT=0` picks a random free port
(aliases will not persist across runs with a random port).

- The computer must be on the router's LAN, or connected to its WireGuard.
- If `xdg-open` is missing (containers, Toolbx), mana also tries
  `flatpak-spawn --host xdg-open`; alternatively set
  `BROWSER="<browser command>" npm run mana`.
- To use mana from another device on the LAN, run `HOST=0.0.0.0 npm run mana`
  and open the computer's LAN address.
- The local server must stay running while you use mana.
- For a remote router, set `LUCI_TARGET` to an address reachable through the
  tunnel (for example `http://10.8.0.1`) and connect the computer to WireGuard
  first. You still need the `Allow-mana` rule described below.

### Remote router over WireGuard

Outside the LAN, reach the router through WireGuard:

1. Create a peer in classic LuCI under **Network → Interfaces → WireGuard**.
2. Import its QR/config on the client.
3. Connect the computer to the tunnel.
4. The `vpn` zone drops input. In **Network → Firewall → Traffic Rules**, add:
   name `Allow-mana`, source `vpn`, destination `This device`, protocol `TCP`,
   port `80` (or `443` for HTTPS), action `ACCEPT`.
5. Run `LUCI_TARGET=http://10.8.0.1 npm run mana`.

Do not expose LuCI or the local mana server directly to the internet.

### On the router (optional)

If you prefer mana to be available without keeping the local server running,
copy the static files to the router:

```sh
scp -r src/* root@192.168.1.1:/www/mana/
echo /www/mana >> /etc/sysupgrade.conf
```

Then open `http://192.168.1.1/mana/`. The router serves both mana and LuCI from
the same origin, so no proxy is needed in this mode.

## Sign in

Open mana at `/mana/` on the router and use your normal OpenWrt username and
password. The session is the same one LuCI uses; the password is never stored
in the browser.

## Navigation

| Section | Page | What it shows |
| --- | --- | --- |
| Status | **Overview** | Router details in two blocks (system and network/services: public IP, DNS, DoH, interfaces, load, memory, WAN traffic, uptime, temperature, AdBlock, WireGuard, DDNS, NTS, offloading), topology and three charts. |
| System | **System Log** | Live kernel and service messages with severity labels, text search and severity filter. |
| Services | **Dynamic DNS** | Configured services, provider, public hostname, current IP, IP source, check/force interval, process state and last/verify/next update times. |
| Services | **HTTPS-DNS-Proxy** | DoH instances, resolvers, bootstrap DNS, listen addresses/ports, enabled state, force-DNS state and canary domains. |
| Services | **WireGuard** | Interface address, listen port, public key, peer table with keepalive, handshake and transfer counters, and existing client configs/QR codes. |
| Services | **AdBlock-Fast** | Service state, blocked-domain count, active/custom lists and the allowed/blocked domain lists. |
| Services | **Chrony-NTS** | Time-sync status, sysntpd state, NTP sources with type and their iburst/NTS/prefer flags, NTS and preferred server. |
| Network | **Connections** | Kernel routes, interfaces and connected clients. |
| Network | **LAN traffic** | Top conntrack flows with source, destination, traffic, packets and timeout. |
| Network | **Firewall** | Zones, forwarding and traffic rules. |

## Client aliases

On **Overview → Clients**, click a client name to turn it into an input. Type
the alias and press **Enter**; **Escape** cancels. The alias is stored by MAC
address in this browser's `localStorage`, so it is remembered the next time you
open mana. It is never sent to the router.

## Diagnostics

When a page detects a configuration problem (for example DoH is configured but
not used, a service is enabled but stopped, or a read fails), a **Diagnostics**
button appears in the top bar. It collects that page's data, replaces IPs, MACs,
hostnames, domains, URLs, keys and names with stable tokens, and opens a
copyable report you can paste into an AI agent.

The button stays hidden while the page looks healthy.

## Live data

Overview, System Log, WireGuard, service status and DDNS status refresh at the
interval selected in the top bar. The minimum is **1 second**, the default is
2 seconds, and the choice is remembered in the browser. The Overview keeps the
last 30 samples for its CPU, memory and WAN throughput charts.

System Log follows the same interval automatically and always opens with the
newest entries at the bottom.

## Language, theme and session

- **ES / EN** in the top bar switches the interface language. By default mana
  follows the browser language.
- The sun/moon control selects light, dark or automatic theme. Automatic follows
  the operating system.
- The logout button ends the session and returns to the login screen.

## Oops

- **A page is empty**: the service may not be installed or configured. Install
  and configure it in classic LuCI; mana only reads what is already there.
- **The router is unreachable**: confirm you are on the same network or
  connected through WireGuard, then reload mana.
- **A value is missing**: mana shows `—` instead of inventing data.

## More documentation

- [Development, tests, deployment and demo](docs/development.md)
- [Data sources: where every value comes from](docs/data-sources.md)
- [Security and provenance](docs/security.md)
- [Read-only feature matrix](docs/luci-feature-matrix.md)

## License

MIT. See `LICENSE`. Vendored VanJS keeps its own MIT license in
`src/vendor/LICENSE`.
