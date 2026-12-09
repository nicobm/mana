# Read-only feature matrix

mana is an observability panel. It never writes UCI, applies changes, installs
packages, reboots, flashes firmware or opens a terminal.

Status legend:

- **Read** — the page reads and displays real router data.
- **Read-only** — the page is intentionally limited to display.
- **Removed** — the operation is out of scope; use classic LuCI or SSH.

## Pages

| Page | Status | Data source |
| --- | --- | --- |
| Overview | Read | `system.board`, `system.info`, `network.interface.dump`, `luci.getUnixtime`, `uci.get system`, `luci-rpc.getDHCPLeases`, `luci.wireguard.getWgInstances` |
| System Log | Read | `log.read` |
| Dynamic DNS | Read | `uci.get ddns`, `luci.ddns.get_services_status`, `luci.ddns.get_ddns_state` |
| HTTPS-DNS-Proxy (DoH) | Read | `uci.get https-dns-proxy`, `luci.https-dns-proxy.getProviders`, `getInitStatus` |
| WireGuard | Read | `uci.get network`, `network.interface.dump`, `luci.wireguard.getWgInstances`, `getPublicAndPrivateKeyFromPrivate` |
| AdBlock-Fast | Read | `uci.get adblock-fast`, `luci.adblock-fast.getInitStatus` |
| Chrony-NTS | Read | `uci.get chrony`, `uci.get system`, `service.list chronyd` |
| DNS | Read | `uci.get dhcp`, `uci.get network` |
| Firewall | Read | `uci.get firewall` |

## Overview

- Interface state, addresses, protocol, traffic counters and uptime.
- DHCP leases and WireGuard peers.
- Router model, kernel, firmware, target, local time, gateway and DNS.
- Topology: internet, router, LAN clients, WireGuard peers.
- 30-sample charts for CPU load (1/5 min), memory and WAN RX/TX rate.

## System Log

- Live kernel and service messages from `log.read`.
- Structured rows with timestamp, severity, facility and message.
- Text search, severity filter and the global refresh interval.

## Diagnostics

- When a page detects a misconfiguration, **Diagnostics** appears in the top bar.
- It builds a copyable report from the current page, obfuscating IPs, MACs,
  hostnames, domains, URLs, keys and names with stable tokens.
- The button stays hidden when the page looks healthy.

## Services

- **Dynamic DNS:** provider, hostname, current IP, process state, last/verify/
  next update times.
- **DoH:** resolver, bootstrap DNS, listen address/port, force-DNS state and
  canary domains.
- **WireGuard:** interface address, listen port, public key, peer table with
  endpoint, handshake and transfer counters, and existing client configs/QR
  codes.
- **AdBlock-Fast:** service state, blocked-domain count, filter lists and the
  allowed/blocked domain lists.
- **Chrony-NTS:** running state, sysntpd state, sources and iburst/NTS/prefer
  flags.

## Network

- **DNS:** dnsmasq forwards and the WAN peer-DNS setting.
- **Firewall:** flow offloading, zones, forwarding, traffic rules and enabled
  state.

## Local-only exception

- **Client display aliases** on Overview → Clients. Click a name, type an alias
  and press Enter. It is stored by MAC address in this browser's `localStorage`
  and remembered on the next visit.
- It is never sent to the router. mana writes nothing to OpenWrt.

## Removed operations

| Operation | Status | Where to do it |
| --- | --- | --- |
| Change router password | Removed | Classic LuCI |
| Flash firmware / factory reset | Removed | Classic LuCI |
| Reboot | Removed | Classic LuCI or SSH |
| Install / remove packages | Removed | Classic LuCI |
| Web terminal (ttyd) | Removed | SSH or classic LuCI |
| Apply / discard UCI changes | Removed | Classic LuCI |

The offline contract test fails if a mutating RPC call appears outside
`src/lib/aliases.js`.
