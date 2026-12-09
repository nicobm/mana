# mana

A modern, minimal, **read-only** web panel for OpenWrt routers, with one editable
exception: client display aliases.

mana replaces the noisy parts of the LuCI interface with a smaller, faster
observability panel. It reads the router through the same LuCI ubus/UCI backend,
never changes router configuration and never opens a terminal. The only thing
you can edit is a client's display alias, stored by MAC in `/etc/config/mana`.

> **mana is a monitoring UI, not an administration UI.**
> Every page is read-only except clicking a client name to save a display alias.
> Use classic LuCI or SSH when you need to modify anything else.

## What read-only means

| Area | mana |
| --- | --- |
| Read router status, interfaces, clients and traffic | **Yes** |
| Read UCI configuration (DoH, WireGuard, DDNS, firewall, etc.) | **Yes** |
| Show live service status, logs and WireGuard handshakes | **Yes** |
| Save client display aliases by MAC in `/etc/config/mana` | **Yes** |
| Change any other UCI option or apply/discard changes | **No** |
| Start, stop, install or remove services and packages | **No** |
| Change the router password | **No** |
| Reboot, flash firmware or factory reset | **No** |
| Open a web terminal or run shell commands | **No** |

There is no Apply bar, no general-purpose config form and no embedded terminal.
The only router writes are the LuCI login form POST and the client alias map.

## Read-only by design

Except for the client alias map, mana only calls read endpoints:

- `uci.get` to read configuration;
- `system.board`, `system.info`, `network.interface.dump`, `log.read`;
- `luci-rpc.getDHCPLeases`, `luci.wireguard.getWgInstances`;
- service status helpers from LuCI apps.

It does **not** call `uci.set`, `uci.add`, `uci.delete`, `uci.apply`,
`rc.init`, `system.reboot`, `file.exec`, `luci.setPassword`, the package
manager, `firstboot` or ttyd, except in `src/lib/aliases.js` for the `mana`
config. The contract test fails if any other mutating call appears.

Password changes, firmware flashing, reboot, package installation and the web
terminal were removed on purpose. Use classic LuCI or SSH for those operations.

## Quick start

Requires Node.js 20 or newer. Nothing is installed on the router.

```sh
git clone https://github.com/nicobm/mana.git
cd mana
npm run dev
```

`npm install` is not needed to run mana; it only installs TypeScript for
`npm run check` and the tests.

`npm run dev` prints the URL to open, for example
<http://127.0.0.1:54321/>. The port is random on every run, so copy the URL from
the terminal. Sign in with the OpenWrt credentials. The default router address
is `http://192.168.1.1`; if your router uses another address, create `.env`
with `LUCI_TARGET=http://<router-ip>` and restart.

For the static demo, open the printed URL with `?demo=1` instead.

## Run mana from your computer

mana is a static app. The intended way to use it is to run it from your computer
and let it talk to the router through the local proxy; the router only needs its
stock LuCI backend.

The local server serves mana and proxies `/cgi-bin/luci` to the router. The
router does **not** need mana installed, and the browser session/cookies are
forwarded to it.

If the router is at OpenWrt's default `192.168.1.1`, no `.env` is needed.
Otherwise:

```sh
cp .env.example .env
# edit LUCI_TARGET=http://<router-ip>
```

The port is chosen at random on every `npm run dev`; the terminal prints the
exact URL (for example `mana: http://127.0.0.1:54321/`). To pin a port, run
`PORT=5173 npm run dev`; if that one is busy, mana exits and asks for another.

- The computer must be on the router's LAN, or connected to its WireGuard.
- To use mana from another device on the LAN, run `HOST=0.0.0.0 npm run dev`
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
5. Set `LUCI_TARGET` to the tunnel address (`http://10.8.0.1`) and restart
   `npm run dev`.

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
| Status | **Overview** | Router model, kernel, firmware, uptime, WAN address and gateway, LAN/WAN/WireGuard topology, CPU load, memory and WAN throughput charts, clients and interfaces. |
| Status | **System Log** | Live kernel and service messages with severity labels, text search, severity filter and the same refresh control. |
| Services | **Dynamic DNS** | Configured services, provider, public hostname, current IP, process state and last/verify/next update times. |
| Services | **HTTPS-DNS-Proxy** | DoH instances, resolvers, bootstrap DNS, listen addresses/ports, force-DNS state and canary domains. |
| Services | **WireGuard** | Interface address, listen port, public key, peer table with handshake and transfer counters, and existing client configs/QR codes. |
| Services | **AdBlock-Fast** | Service state, blocked-domain count, filter lists with sizes and the allowed/blocked domain lists. |
| Services | **Chrony-NTS** | Time-sync status, sysntpd state, NTP sources and their iburst/NTS/prefer flags. |
| Network | **DNS** | dnsmasq forwards and the WAN peer-DNS setting. |
| Network | **Firewall** | Zones, forwarding, traffic rules and flow-offloading state. |

## Client aliases

On **Overview → Clients**, click a client name to turn it into an input. Type
the alias and press **Enter**; **Escape** cancels. The alias is stored by MAC
address in `/etc/config/mana`, so it is remembered the next time you open mana.
This is the only editable value in the app.

## Live data

Overview, System Log, service status and DDNS status refresh at the interval
selected in the page header. The minimum is **1 second**, the default is 10
seconds, and the choice is remembered in the browser. The Overview keeps the
last 30 samples for its CPU, memory and WAN throughput charts.

WireGuard has the same refresh control. System Log keeps automatic refresh off
by default; use its **Enable real-time** button to follow the same interval.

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
- [Security and provenance](docs/security.md)
- [Read-only feature matrix](docs/luci-feature-matrix.md)

## License

MIT. See `LICENSE`. Vendored VanJS keeps its own MIT license in
`src/vendor/LICENSE`.
