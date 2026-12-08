# mana

A modern, minimal web UI for OpenWrt routers.

mana replaces the noisy parts of the LuCI interface with a smaller, faster
panel for daily use. It talks to the same router backend (ubus/UCI), so it can
live beside classic LuCI without changing the system.

## Remote access

mana is served by the router itself; it has no separate backend. To use it
remotely, first reach the router over a secure path. Do not expose LuCI or mana
directly to the internet.

**Recommended: WireGuard.**

1. Create a peer in **Services → WireGuard** and import its QR/config into the
   WireGuard app.
2. Connect the device to the tunnel.
3. The `vpn` zone drops input by default. In **Network → Firewall → Traffic
   Rules**, add a rule: name `Allow-mana`, source `vpn`, destination
   `This device`, protocol `TCP`, port `80`, action `ACCEPT` (use `443` if you
   serve uhttpd over HTTPS).
4. Open `http://10.8.0.1/mana/` through the tunnel and sign in.

If uhttpd is bound only to the LAN interface, bind it to `wg0` or use an SSH
tunnel/reverse proxy. mana itself does not open any port.

For development against a remote router, run mana locally and put the router
URL in `.env`:

```sh
LUCI_TARGET=http://<router-ip>
npm run dev
```

The dev server proxies `/cgi-bin/luci`; this is for development only. The
published demo never connects to a router.

To install mana on the router itself, see
[Deploy to the router](docs/development.md#deploy-to-the-router).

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
