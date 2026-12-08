# mana

A modern, minimal web UI for OpenWrt routers.

mana replaces the noisy parts of the LuCI interface with a smaller, faster
panel for daily use. It talks to the same router backend (ubus/UCI), so it can
live beside classic LuCI without changing the system.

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

1. Create a peer in **Services → WireGuard** and import its QR/config.
2. Connect the computer to the tunnel.
3. The `vpn` zone drops input. In **Network → Firewall → Traffic Rules**, add:
   name `Allow-mana`, source `vpn`, destination `This device`, protocol `TCP`,
   port `80` (or `443` for HTTPS), action `ACCEPT`.
4. Set `LUCI_TARGET` to the tunnel address (`http://10.8.0.1`) and restart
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

| Section | Page | What it is for |
| --- | --- | --- |
| Status | **Overview** | Router summary, local time, topology, clients and aliases. |
| Services | **Dynamic DNS** | Provider, lookup host, subdomain, username and token. HTTPS is always on. |
| Services | **HTTPS-DNS-Proxy** | DoH instances, provider selection, resolver and bootstrap DNS. |
| Services | **WireGuard** | Interface, peers, keys, client config and QR. |
| Services | **AdBlock-Fast** | Filter lists and the Force Router DNS toggle. |
| Services | **Chrony-NTS** | NTP sources with iburst/NTS and the system NTP (sysntpd) toggle. |
| Network | **DNS** | dnsmasq forwards and WAN peer-DNS behaviour. |
| Network | **Firewall** | Zones, traffic rules, forwarding and flow offloading. |
| System | **Administration** | Change the router login password. |
| System | **Firmware** | Select a firmware image and apply it. |
| System | **Reboot** | Restart the router with confirmation. |
| System | **ttyd** | Embedded web terminal with start/stop controls. |

## Clients and aliases (Overview)

The **Clients** table lists wired and WireGuard clients.

- Click a client name to edit its alias.
- Type the new name and press **Enter**. The change is staged, not saved yet.
- Press **Apply** in the bottom bar to persist it.
- **Discard** reverts the staged alias.

Aliases are stored in `/etc/config/mana`; they are display names only. They do
not change DHCP hostnames or DNS.

## Change and apply model

mana follows LuCI's safe apply model:

1. Editing a page only **stages** changes.
2. A bar at the bottom shows how many changes are pending.
3. The **Changes** button in the top bar shows the exact `uci` commands that
   will run, grouped by `/etc/config/*`.
4. **Apply** saves all staged changes and confirms them with LuCI's rollback
   protection. If confirmation fails, the router rolls back.
5. **Discard** reverts everything that was staged.

Changes are never committed one by one. Check the bar before leaving a page.

## Live data

Overview, service status and DDNS status refresh every 4 seconds while the tab
is visible. Forms pause the refresh while you are editing, so your draft is not
overwritten.

## Language, theme and session

- **ES / EN** in the top bar switches the interface language. By default mana
  follows the browser language.
- The sun/moon control selects light, dark or automatic theme. Automatic follows
  the operating system.
- The logout button ends the session and returns to the login screen.

## Install and remove services

When a service package is missing, its page names the package and shows a large
**Install** button. Installing uses the OpenWrt package manager and streams a
log at the bottom of the screen.

Once installed, the service header shows **Start**, **Stop**, **Restart** and
**Uninstall package**. Uninstall asks for confirmation in a dialog.

## Oops

- **A page says the package is not installed**: install it from that page.
- **Apply failed**: the router rolled back and nothing was committed. Read the
  message in the bar and try again.
- **The router is unreachable**: confirm you are on the same network or
  connected through WireGuard, then reload mana.

## More documentation

- [Development, tests, deployment and demo](docs/development.md)
- [Security and provenance](docs/security.md)
- [LuCI/ER605 feature matrix](docs/luci-feature-matrix.md)

## License

MIT. See `LICENSE`. Vendored VanJS keeps its own MIT license in
`src/vendor/LICENSE`.
