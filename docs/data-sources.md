# Data sources

mana is read-only. Every value shown in the UI comes from one of these sources:

- `uci.get` (only reads configuration);
- ubus status objects;
- LuCI read-only helper methods;
- the browser's local `localStorage` for display aliases.

There are no `uci.set`, `uci.add`, `uci.delete`, `uci.apply`, `uci.commit`,
`file.exec`, `system.reboot`, package-manager or ttyd calls.

## Common data

| Shown as | Source | Notes |
| --- | --- | --- |
| Router model, hostname, system, kernel, firmware, target | `system.board` | Model and release metadata. |
| Uptime, load average, memory | `system.info` | `uptime`, `load`, `memory`. |
| Local time | `luci.getUnixtime` + `uci.get system` | Uses `zonename`; falls back to `timezone` if `zonename` is absent. |
| Hostname, description, timezone | `uci.get system` | Reads any `system` section with `zonename` or `timezone`. |
| Interfaces, addresses, traffic counters, uptime | `network.interface.dump` | WAN/LAN/loopback and other interfaces. |
| Public/WAN IP | `network.interface.dump` | WAN `ipv4-address` first, then `ipv6-address`. If the address is private or CGNAT, mana labels it as such; it cannot discover a different public IP behind CGNAT. |
| DNS currently configured | `uci.get dhcp` + `network.interface.dump` | Prefers dnsmasq `server` / `doh_server`; falls back to WAN `dns-server`. |
| DHCP clients | `luci-rpc.getDHCPLeases` | Reads `dhcp_leases` (IPv4); supports `dhcp_leases4` as a compatibility fallback. Uses hostname, IP, MAC and lease expiry. |
| WireGuard peers | `luci.wireguard.getWgInstances` | Endpoint, latest handshake and transfer counters. |
| WireGuard interface and peer config | `uci.get network` | `proto=wireguard` section, peer sections and keys. |
| Temperature | `luci.dashboard.temperature.read`, else `/sys/class/thermal/*/temp` | The probe runs once per session. If the router exposes no sensor, mana stops asking until the page is reloaded and hides the tile. `luci-mod-dashboard` is optional; the kernel thermal class is read with `file.list`/`file.read` (millidegrees Celsius). |
| Client aliases | Browser `localStorage` | Keyed by MAC (or IP for VPN peers). Never sent to the router. |

## Overview

- **Tiles**: public/WAN IP, DNS, DoH, connected interfaces, load average,
  memory, WAN traffic, uptime and temperature when the router exposes a sensor.
- **Router details**: model, hostname, local time, timezone, system, kernel,
  firmware, platform, gateway, DNS, load, memory, active AdBlock lists, blocked
  domain count, WireGuard state, DDNS domain and state, NTS server and the
  flow offloading type.
- **Topology**: router, LAN clients (DHCP leases), WireGuard peers and the local
  aliases. Addresses and names come from the sources above.
- **Charts**: bounded history of `system.info` load/memory and WAN interface
  counters. Traffic is the delta between consecutive samples.

## Services

### Dynamic DNS

| Field | Source |
| --- | --- |
| Provider, hostname, domain, username, enabled | `uci.get ddns` |
| Running PID, current IP, last/next update | `luci.ddns.get_services_status` |
| Version, enabled state, list update | `luci.ddns.get_ddns_state` |

### HTTPS-DNS-Proxy (DoH)

| Field | Source |
| --- | --- |
| Resolver URL, bootstrap DNS, listen address/port | `uci.get https-dns-proxy` |
| Provider names | `luci.https-dns-proxy.getProviders` |
| Running, enabled, version, Force DNS ports | `luci.https-dns-proxy.getInitStatus` |

### WireGuard

| Field | Source |
| --- | --- |
| Interface name, listen port, addresses | `uci.get network` |
| Public key | `luci.wireguard.getPublicAndPrivateKeyFromPrivate` |
| Peer description, public key, PSK, allowed IPs, keepalive | `uci.get network` |
| Endpoint, latest handshake, RX/TX | `luci.wireguard.getWgInstances` |
| Interface up/down | `network.interface.dump` |
| Client config and QR | Derived from the read-only UCI keys; never written back. |

### AdBlock-Fast

| Field | Source |
| --- | --- |
| Enabled, DNS backend, Force DNS, verbosity | `uci.get adblock-fast` |
| Lists, URLs, action and enabled flag | `uci.get adblock-fast` |
| Service state, blocked entries, version | `luci.adblock-fast.getInitStatus` |
| List sizes | `luci.adblock-fast.getInitStatus` (`file_url`) |

### Chrony-NTS

| Field | Source |
| --- | --- |
| Sources, hostname, type, iburst/NTS/prefer | `uci.get chrony` |
| Running state | `service.list` for `chronyd` |
| System NTP state | `uci.get system` (`ntp.enabled`) |

## Network

### Connections

| Field | Source |
| --- | --- |
| Interfaces, addresses and counters | `network.interface.dump` |
| Routes | `network.interface.dump` (`route`, `route6`) |
| Clients | `luci-rpc.getDHCPLeases` and `luci.wireguard.getWgInstances` |

The page lists the kernel routes, the interfaces and the connected clients.
Client aliases stay in the browser's `localStorage`, keyed by MAC. Everything
is read-only.

The former DNS page was removed from this section: the Overview shows the DNS
the router currently uses, and **Services → HTTPS-DNS-Proxy** shows the DoH
instances.

### LAN traffic

| Field | Source |
| --- | --- |
| Active flows, source, destination, bytes, packets, timeout | `luci.getConntrackList` |

The page shows the top 100 flows by traffic. It is a read-only snapshot of the
router's conntrack table.

### Firewall

| Field | Source |
| --- | --- |
| Zones | `uci.get firewall` (`input`, `output`, `forward`, `masq`, `mtu_fix`, `network`) |
| Traffic rules | `uci.get firewall` (`name`, `src`, `dest`, `proto`, `dest_port`, `target`, `enabled`) |

Flow offloading is summarized on the Overview; it is read there from
`uci.get firewall` (`flow_offloading`, `flow_offloading_hw`).

## System Log

- Source: `log.read` with `{ lines, stream: false, oneshot: true }`.
- Entries: `{ time, priority, msg }`.
- `priority` is decoded as `facility * 8 + severity`.
- System Log follows the global refresh interval and always shows the newest
  entries at the bottom.

## Diagnostics

- The **Diagnostics** button appears only when a page detects a configuration
  problem.
- It builds a report from the current page's already-loaded data.
- IPs, MACs, hostnames, domains, URLs, keys and name fields are replaced by
  stable tokens (`IP_1`, `MAC_1`, `DOMAIN_1`, `KEY_1`, `TEXT_1`, ...).
- Copy is done by the browser; nothing is sent to the router or an external
  service.

## What mana cannot know

- The real public IP behind carrier-grade NAT: it can only show the WAN address
  assigned to the router and label it `CGNAT`/`Private WAN`.
- A device's MAC address over WireGuard: WireGuard is L3 and does not expose
  MAC addresses.
- Whether a client actually uses the router DNS: a phone or browser may use its
  own DoH. `dnsleaktest.com` from a LAN device with browser Secure DNS disabled
  is the reliable external check.
- Whether a WireGuard peer is disconnected: WireGuard has no disconnect event.
  mana shows `Online` while the latest handshake is younger than 3 minutes.
- The router temperature when the kernel exposes no sensor. For example, the
  TP-Link ER605 v2 on OpenWrt has no `/sys/class/thermal` zone and no hwmon
  device, so mana hides the temperature tile instead of inventing a value.

## Implementation map

| File | Responsibility |
| --- | --- |
| `src/lib/rpc.js` | Same-origin ubus JSON-RPC client. |
| `src/lib/demo.js` | Synthetic demo data; never used against a real router. |
| `src/lib/clients.js` | DHCP leases and WireGuard peers. |
| `src/lib/doh.js` | DoH configuration, providers and status. |
| `src/lib/wireguard.js` | WireGuard interface, peers and runtime. |
| `src/lib/adblock.js` | AdBlock-Fast configuration and status. |
| `src/lib/chrony.js` | Chrony sources and status. |
| `src/lib/ddns.js` | Dynamic DNS services and status. |
| `src/lib/system-log.js` | `log.read` parsing and bounded log state. |
| `src/lib/diagnostics.js` | Page registry, report builder and obfuscation. |
| `src/lib/aliases.js` | Browser-local aliases only. |
| `src/routes/dashboard.js` | Overview tiles, router details, topology, charts and system data. |
| `src/routes/network-connections.js` | Routes, interfaces, clients and browser-local aliases. |
| `src/routes/network-traffic.js` | Top conntrack flows by traffic. |
| `src/routes/firewall.js` | Firewall zones and traffic rules. |
