# LuCI feature matrix for the ER605 v2 guide

Source of truth: `~/Proyectos/er605-v2-openwrt` (README + interactive guide).
Target: OpenWrt 25.12 on TP-Link ER605 v2, IPv4-only, no Wi-Fi.

Status legend:

- **Done** — UI and real endpoint/RPC implemented; demo works too.
- **Partial** — UI/demo works, but the real UCI mapping or a sub-feature is still missing.
- **Missing** — not implemented yet.
- **Out of scope** — intentionally not in mana.

## Guide Part 2 — GUI configuration

| Guide step | LuCI location | Mana location | Status | Notes |
| --- | --- | --- | --- | --- |
| 1. Password | System → Administration | — | Out of scope | You change it from the router. |
| 2. Firmware online checking | System / Attended Sysupgrade | System → Firmware | Done | Toggle stages `attendedsysupgrade.client.login_check_for_upgrades=0`. |
| 3. Firewall WAN → DROP | Network → Firewall → Zones → wan Input | Network → Firewall → Zones | Done | Input policy is editable and staged. |
| 4. Disable ping | Network → Firewall → Traffic Rules → Allow-Ping | Network → Firewall → Traffic rules | Done | Rule enable/disable is staged. |
| 5. Hardware flow offloading | Network → Firewall → General Settings | Network → Firewall → Flow offloading | Done | Software/hardware toggles staged. |
| 6. Disable IPv6 | Interfaces: delete `wan6`; LAN Edit → DHCP → IPv6 Settings | Network → Interfaces | Done | Delete interface + LAN RA/DHCPv6 toggles. |
| 7. DNS over HTTPS (DoH) | Services → HTTPS DNS Proxy + Network → DNS | Services → HTTPS-DNS-Proxy; Network → DNS | Partial | Real instance CRUD (`resolver_url`, `bootstrap_dns`, listen addr/port), `force_dns` and canary domains. Advanced global defaults, heartbeat and multi-dnsmasq options are not exposed yet. |
| 7b. Remove stale forward `127.0.0.1#5054` | Network → DNS → Forwards | Network → DNS | Done | Forwards list is editable. |
| 7c. Force Router DNS / canary domains | HTTPS DNS Proxy → Service Options | Services → HTTPS-DNS-Proxy | Done | `force_dns`, iCloud and Mozilla canary domains staged through UCI. |
| 7d. Untick “Use DNS servers advertised by peer” | Interfaces → WAN → Advanced | Network → DNS | Done | `peerdns` toggle staged on `network.wan`. |
| 8. AdBlock-Fast + Hagezi Pro | Software + Services → AdBlock-Fast Fast | Services → AdBlock-Fast | Done | Real `adblock-fast` UCI: `file_url` list checkboxes, block/allow action, domains, DNS service, force DNS and verbosity; staged via Apply. |
| 8b. gawk/grep/sed/coreutils-sort | Software | — | Out of scope | Optional speed-up packages; install from terminal. |
| 9. DDNS DuckDNS | Services → Dynamic DNS | Services → Dynamic DNS | Partial | Provider/host/domain/user/token/HTTPS fields; real UCI mapping pending. |
| 10. WireGuard | Network → Interfaces + Firewall + Peers/QR | Network → Interfaces; Services → WireGuard; Overview | Partial | WireGuard interface fields (private/public key, listen port, addresses, no-host-routes, disabled/auto) and live stats work. Peer add/edit, allowed IPs, PSKs, QR and the VPN firewall zone/rules are still missing. |
| 11. NTP with NTS | Services → Chrony-NTS + System → Time Synchronization | Services → Chrony-NTS; System → Time sync | Done | Real `server`/`pool`/`peer` UCI editing with enabled, iburst, NTS and prefer; delete the default pool. Advanced allow/stepping/logging/smoothing fields are intentionally omitted. |
| 11b. Disable sysntpd | System → Startup | System → Time sync | Done | “Enable NTP client” toggle; `rc.init(sysntpd, enable/disable)`. |

## Other screens

| Feature | Mana location | Status | Notes |
| --- | --- | --- | --- |
| Overview (topology + clients) | Status → Overview | Done | Real data from `system.board/info`, `network.interface.dump`, `luci-rpc.getDHCPLeases`, `luci.wireguard.getWgInstances`. |
| Client aliases | Status → Overview → Clients | Done | Click a name, Enter to stage, Apply to persist in `/etc/config/mana`. |
| System general/time/language | System | Done | Tabs General / Time / Language; Logging intentionally omitted. Hostname, description, timezone, local time, time format, NTP client toggle, Chrony link, language/theme. |
| Interfaces list/detail/up-down/restart/edit | Network → Interfaces | Done | Demo works; real RPC and UCI staging implemented, including WireGuard interface options. Devices/Global tabs and Add interface are still missing. |
| WireGuard stats | Status → WireGuard | Done | `luci.wireguard.getWgInstances`; handshakes/traffic. |
| Logout | Top bar | Done | LuCI `/admin/logout`; demo session cleared. |
| Language ES/EN | Top bar | Done | Auto-detect by browser; manual toggle persisted. |
| Theme auto/light/dark | Top bar | Done | Auto follows `prefers-color-scheme`. |
| Apply model | Global changes bar | Done | UCI staging, LuCI `apply_rollback` + `confirm` with token, 90 s rollback, reload. |
| Reboot | System → Reboot | Done | `system.reboot`; demo simulates. |
| Firmware upload/flash | System → Firmware | Partial | UI + demo; real upload/validation/flash still needs the LuCI cgi-io upload path. |
| SSH terminal | System → SSH | Partial | Real `ttyd` UCI (enabled, port, `@lan`/`@wg0`), automatic `Allow-ttyd` rule for the vpn zone, install gate. The embedded terminal (iframe/ttyd) is still missing; the config page links to the ttyd port details. |
| Backup/restore | System → Firmware | Missing | Not implemented yet. |

## Priority for the next pass

1. **Remaining HTTPS-DNS-Proxy options**: global instance defaults, heartbeat and multi-dnsmasq selection. Instances, force DNS and canaries are wired. None of the router-facing paths have been validated with a live session yet.
2. **WireGuard peers**: add/remove peers, allowed IPs, keys/PSK, client config + QR, `vpn` zone and Allow-VPN-DNS / Allow-WireGuard rules.
3. **Firmware upload**: LuCI cgi-io upload to `/tmp/firmware.bin`, `system.validate_firmware_image`, `sysupgrade --test`, then flash.
4. **DoH advanced options**: update-dnsmasq-config, force DNS, canary domains, stale forward cleanup.
5. **SSH terminal**: ttyd service + xterm.js (lazy-loaded) or iframe.
6. **Backup/restore** if needed.

## Notes

- All real changes go through `uci.set/add/delete` and the global Apply bar. Nothing is committed until Apply + confirm.
- Service forms with a real mapping (AdBlock, Chrony, DDNS, ttyd) enable Save in
  real mode. DoH and WireGuard still show a preview note and disable Save until
  their UCI options are wired. They do not pretend to save.
- The demo (`?demo=1`, or the generated `demo/` folder on GitHub Pages)
  simulates every flow, including install/uninstall and aliases.
- When a package is removed, LuCI drops its menu entry and the direct URL returns
  404. mana keeps the entry as an install shortcut, updates its status dot and
  re-reads the package list whenever a service page is opened.
