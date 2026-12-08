# mana

A modern, minimal web UI for OpenWrt routers.

mana replaces the noisy parts of the LuCI interface with a smaller, faster
panel for daily use. It talks to the same router backend (ubus/UCI), so it can
live beside classic LuCI without changing the system.

## Sign in

Open mana at `/mana/` on the router and use your normal OpenWrt username and
password. The session is the same one LuCI uses; the password is never stored
in the browser.

## Navigation

| Section | Page | What it is for |
| --- | --- | --- |
| Status | **Overview** | Router summary, local time, topology, clients, aliases and WireGuard peer stats. |
| Services | **Dynamic DNS** | DDNS services, hostname, token, status and last/next update. |
| Services | **HTTPS-DNS-Proxy** | DNS over HTTPS instances: resolver URL, bootstrap DNS and listen address/port. |
| Services | **WireGuard** | WireGuard tunnel settings and peers. |
| Services | **AdBlock-Fast** | Filter lists, allowed/blocked domains and service settings. |
| Services | **Chrony-NTS** | NTP sources (server/pool/peer) with iburst, NTS and prefer. |
| Network | **Interfaces** | Interface list, up/down, restart, static/DHCP and WireGuard settings. |
| Network | **DNS** | dnsmasq forwards, canary domains and upstream DNS behaviour. |
| Network | **Firewall** | Zones, forwards, flow offloading and traffic-rule toggles. |
| System | **System** | Hostname, description, timezone, clock, NTP, language and theme. |
| System | **Firmware** | Firmware image selection and online-check setting. |
| System | **Reboot** | Restart the router with confirmation. |
| System | **ttyd** | Web terminal configuration and install shortcut. |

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
3. **Apply** saves all staged changes and confirms them with LuCI's rollback
   protection. If confirmation fails, the router rolls back.
4. **Discard** reverts everything that was staged.

Changes are never committed one by one. Check the bar before leaving a page.

## Live data

Overview, Interfaces, WireGuard stats and DDNS status refresh every 4 seconds
while the tab is visible. Forms pause the refresh while you are editing, so your
draft is not overwritten.

## Language, theme and session

- **ES / EN** in the top bar switches the interface language. By default mana
  follows the browser language.
- The sun/moon control selects light, dark or automatic theme. Automatic follows
  the operating system.
- The logout button ends the session and returns to the login screen.

## Install and remove services

If a service package is missing, its page shows an install button. Installing
uses the OpenWrt package manager.

The **Packages** panel at the bottom of each service page lists the packages
behind that service and lets you remove them. Removing a required package
disables the service until it is installed again.

## Oops

- **A page says the package is not installed**: install it from that page, then
  apply.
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
