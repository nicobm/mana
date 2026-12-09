// @ts-check

/**
 * Demo mode: fictional router, zero requests to the real router.
 *
 * It is enabled with `?demo=1`, or by the generated `demo/demo-config.js`
 * bundle served on GitHub Pages. It is never persisted, so a real deployment
 * cannot accidentally stay in demo mode.
 */

export const demoMode =
  /** @type {any} */ (globalThis).MANA_DEMO === true ||
  new URLSearchParams(location.search).get('demo') === '1';

let demoLoggedIn = demoMode;

const BOOT_MS = Date.now() - (6 * 86400 + 14 * 3600 + 9 * 60) * 1000;

/**
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * @param {number} length
 * @returns {string}
 */
function randomToken(length) {
  const alphabet = 'abcdef0123456789';
  return Array.from({ length }, () => alphabet[randomInt(0, alphabet.length - 1)]).join('');
}

/**
 * Random base64 payload shaped like a WireGuard key (32 bytes).
 *
 * @returns {string}
 */
function randomWireguardKey() {
  return btoa(
    String.fromCharCode(...Array.from({ length: 32 }, () => randomInt(0, 255))),
  );
}

/**
 * Locally administered MAC with a fully random tail.
 *
 * @returns {string}
 */
function randomMac() {
  const tail = Array.from({ length: 5 }, () => randomInt(0, 255).toString(16).padStart(2, '0'));
  return ['02', ...tail].join(':');
}

const LAN_PREFIX = '192.0.2';
const WAN_IP = `203.0.113.${randomInt(2, 254)}`;
const HOSTNAME = `mana-demo-${randomToken(4)}`;
const ULA_PREFIX = `2001:db8:${randomToken(4)}:${randomToken(4)}::/48`;
const DEVICE_MACS = [randomMac(), randomMac(), randomMac(), randomMac()];

/**
 * Counters must grow between polls so the dashboard's rate chart is meaningful.
 * They are random at load and never decrease.
 */
const TRAFFIC = {
  loopback: { rx: 4_294_967, tx: 4_294_967 },
  lan: { rx: randomInt(1_000_000_000, 200_000_000_000), tx: randomInt(1_000_000_000, 500_000_000_000) },
  wan: { rx: randomInt(1_000_000_000, 90_000_000_000), tx: randomInt(1_000_000_000, 20_000_000_000) },
  wan6: { rx: randomInt(100_000_000, 8_000_000_000), tx: randomInt(10_000_000, 2_000_000_000) },
};

/**
 * @param {keyof typeof TRAFFIC} key
 * @param {number} rxMin
 * @param {number} rxMax
 * @param {number} txMin
 * @param {number} txMax
 * @returns {{ rx_bytes: number, tx_bytes: number }}
 */
function advanceTraffic(key, rxMin, rxMax, txMin, txMax) {
  const entry = TRAFFIC[key];
  entry.rx += randomInt(rxMin, rxMax);
  entry.tx += randomInt(txMin, txMax);
  return { rx_bytes: entry.rx, tx_bytes: entry.tx };
}

const NAME_PREFIXES = [
  'Amber',
  'Cobalt',
  'Crimson',
  'Frost',
  'Ivory',
  'Lunar',
  'Mint',
  'Neon',
  'Nova',
  'Onyx',
  'Pixel',
  'Quiet',
  'Rapid',
  'Silver',
  'Solar',
  'Turbo',
];

const NAME_SUFFIXES = [
  'Falcon',
  'Otter',
  'Comet',
  'Panda',
  'Lynx',
  'Orbit',
  'Willow',
  'Cedar',
  'Dolphin',
  'Sparrow',
  'Fox',
  'Koala',
  'Raven',
  'Tiger',
  'Wolf',
  'Heron',
];

/**
 * @returns {string}
 */
function randomDeviceName() {
  const prefix = NAME_PREFIXES[randomInt(0, NAME_PREFIXES.length - 1)];
  const suffix = NAME_SUFFIXES[randomInt(0, NAME_SUFFIXES.length - 1)];
  return `${prefix} ${suffix} ${randomToken(3).toUpperCase()}`;
}

/**
 * @param {number} count
 * @param {Set<string>} [exclude]
 * @returns {string[]}
 */
function uniqueDeviceNames(count, exclude = new Set()) {
  const names = new Set();

  while (names.size < count) {
    const name = randomDeviceName();
    if (!exclude.has(name)) names.add(name);
  }

  return [...names];
}

const CLIENT_COUNT = randomInt(4, 8);
const CLIENT_NAMES = uniqueDeviceNames(CLIENT_COUNT);
/** @type {Record<string, any> | null} */
let demoWg = null;
/** @type {{ values: Record<string, unknown> } | null} */
let demoFirewall = null;
/** @type {{ time: number, priority: number, msg: string }[]} */
let demoLogBuffer = [];
let demoLogSeeded = false;

const CLIENTS = CLIENT_NAMES.map((name, index) => ({
  name,
  mac: randomMac(),
  ip: `${LAN_PREFIX}.${20 + index * 7}`,
  rx: randomInt(1_000_000, 80_000_000_000),
  tx: randomInt(1_000_000, 200_000_000_000),
}));

/**
 * @returns {number}
 */
function uptime() {
  return Math.floor((Date.now() - BOOT_MS) / 1000);
}

/**
 * @returns {Promise<void>}
 */
function delay() {
  return new Promise((resolve) => setTimeout(resolve, 120 + Math.random() * 160));
}

function board() {
  return {
    model: 'Demo Router',
    hostname: HOSTNAME,
    system: 'OpenWrt 25.12.6 r33311-2a2f5c1e0b',
    kernel: '6.6.119',
    release: {
      description: 'OpenWrt 25.12.6',
      version: '25.12.6',
      revision: 'r33311-2a2f5c1e0b',
      target: 'ramips/mt7621',
    },
  };
}

function info() {
  return {
    uptime: uptime(),
    load: [randomInt(1, 90), randomInt(1, 60), randomInt(1, 40)].map(
      (value) => Math.round((value / 100) * 65536),
    ),
    memory: {
      total: 268_435_456,
      free: 106_954_752,
      buffered: 8_388_608,
      cached: 65_011_712,
      shared: 2_097_152,
    },
  };
}

function interfaces() {  const up = uptime();

  return [
    {
      interface: 'loopback',
      up: true,
      proto: 'static',
      device: 'lo',
      uptime: up,
      'ipv4-address': [{ address: '127.0.0.1', mask: 8 }],
      statistics: advanceTraffic('loopback', 0, 400, 0, 400),
    },
    {
      interface: 'lan',
      up: true,
      proto: 'static',
      device: 'br-lan',
      uptime: up,
      'ipv4-address': [{ address: `${LAN_PREFIX}.1`, mask: 24 }],
      route: [
        { target: `${LAN_PREFIX}.0`, mask: 24, nexthop: '', metric: 0, protocol: 'static' },
      ],
      statistics: advanceTraffic('lan', 60_000, 900_000, 40_000, 600_000),
    },
    {
      interface: 'wan',
      up: true,
      proto: 'dhcp',
      device: 'eth0.2',
      uptime: up - 42,
      'ipv4-address': [{ address: WAN_IP, mask: 24 }],
      route: [
        { target: '0.0.0.0', mask: 0, nexthop: '203.0.113.1', metric: 0, protocol: 'dhcp' },
      ],
      'dns-server': ['203.0.113.1', '198.51.100.1'],
      statistics: advanceTraffic('wan', 40_000, 700_000, 12_000, 220_000),
    },
    {
      interface: 'wan6',
      up: true,
      proto: 'dhcpv6',
      device: 'eth0.2',
      uptime: up - 40,
      'ipv6-address': [{ address: '2001:db8::2', mask: 64 }],
      route6: [{ target: '::', mask: 0, nexthop: '2001:db8::1', metric: 1024, protocol: 'static' }],
      statistics: advanceTraffic('wan6', 4_000, 80_000, 1_000, 30_000),
    },
  ];
}

function dhcpLeases() {
  const now = Math.floor(Date.now() / 1000);
  const expires = now + 86400;

  return {
    dhcp_leases4: CLIENTS.map((client) => ({
      macaddr: client.mac,
      ipaddr: client.ip,
      hostname: client.name,
      expires,
    })),
    dhcp_leases6: [],
  };
}

function conntrackList() {
  /** @type {any[]} */
  const entries = [];
  const count = 8 + randomInt(0, 8);
  const tcpPorts = [80, 443, 22, 8080];
  const udpPorts = [53, 123, 443, 51820];

  for (let i = 0; i < count; i += 1) {
    const ipv6 = Math.random() > 0.75;
    const tcp = Math.random() > 0.35;
    const destination = ipv6
      ? `2001:db8::${10 + randomInt(0, 80)}`
      : `203.0.113.${10 + randomInt(0, 80)}`;

    entries.push({
      layer3: ipv6 ? 'ipv6' : 'ipv4',
      layer4: tcp ? 'tcp' : 'udp',
      src: ipv6 ? `2001:db8::${100 + i}` : `${LAN_PREFIX}.${20 + i}`,
      dst: destination,
      sport: randomInt(30000, 65000),
      dport: tcp
        ? tcpPorts[randomInt(0, tcpPorts.length - 1)]
        : udpPorts[randomInt(0, udpPorts.length - 1)],
      bytes: randomInt(500, 500_000_000),
      packets: randomInt(10, 200_000),
      timeout: randomInt(30, 86000),
    });
  }

  return { result: entries };
}

function wireGuard() {
  if (demoWg) return demoWg;

  const now = Math.floor(Date.now() / 1000);
  const count = 2 + Math.floor(Math.random() * 3);
  const names = uniqueDeviceNames(count, new Set(CLIENT_NAMES));
  const peers = names.slice(0, count).map((name, index) => {
    const online = index === 0 ? true : Math.random() > 0.3;
    return {
      name,
      allowed_ips: [`${LAN_PREFIX}.${100 + index}/32`],
      public_key: randomWireguardKey(),
      endpoint: `${WAN_IP}:${randomInt(30000, 65000)}`,
      latest_handshake: online
        ? now - randomInt(5, 150)
        : now - randomInt(3000, 200000),
      transfer_rx: randomInt(10_000, 900_000_000),
      transfer_tx: randomInt(10_000, 400_000_000),
    };
  });

  demoWg = {
    wg0: {
      name: 'wg0',
      up: true,
      listen_port: 53300 + randomInt(0, 99),
      peers,
    },
  };

  return demoWg;
}

/**
 * One synthetic syslog entry. Uses only documentation ranges and the random
 * demo client names.
 *
 * @param {number} time
 * @returns {{ time: number, priority: number, msg: string }}
 */
function makeLogEntry(time) {
  const pid = randomInt(1000, 9000);
  const client = CLIENTS[randomInt(0, CLIENTS.length - 1)];
  const host = `${randomToken(6)}.example.net`;
  const ip = `${LAN_PREFIX}.${2 + randomInt(0, 250)}`;
  const sec = uptime();
  const templates = [
    { priority: 0 * 8 + 6, msg: `kernel: [${sec}.${randomInt(0, 999)}] br-lan: port ${1 + randomInt(0, 4)} entered forwarding state` },
    { priority: 0 * 8 + 6, msg: `kernel: [${sec}.${randomInt(0, 999)}] IPv6: ADDRCONF(NETDEV_CHANGE): eth0.2: link becomes ready` },
    { priority: 3 * 8 + 6, msg: `netifd: Interface 'wan' is now up` },
    { priority: 3 * 8 + 4, msg: `netifd: Interface 'wan' is now down` },
    { priority: 3 * 8 + 6, msg: `dnsmasq[${pid}]: query[A] ${host} from ${ip}` },
    { priority: 3 * 8 + 6, msg: `dnsmasq[${pid}]: forwarded ${host} to 127.0.0.1#5053` },
    { priority: 3 * 8 + 6, msg: `dnsmasq[${pid}]: reply ${host} is 203.0.113.${2 + randomInt(0, 250)}` },
    { priority: 4 * 8 + 5, msg: `dropbear[${pid}]: login attempt from ${ip}` },
    { priority: 12 * 8 + 6, msg: `chronyd: Selected source 203.0.113.${2 + randomInt(0, 250)}` },
    { priority: 3 * 8 + 6, msg: `adblock-fast: blocklist update completed (${100_000 + randomInt(0, 800_000)} domains)` },
    { priority: 3 * 8 + 6, msg: `wireguard: wg0: peer ${client.name} handshake completed` },
    { priority: 3 * 8 + 6, msg: `uhttpd[${pid}]: request: GET /cgi-bin/luci/admin/ubus` },
    { priority: 3 * 8 + 6, msg: `odhcpd[${pid}]: DHCPV6 CONFIRM from ${ip}` },
  ];
  const pick = templates[randomInt(0, templates.length - 1)];

  return { time, priority: pick.priority, msg: pick.msg };
}

/** @returns {void} */
function seedDemoLog() {
  if (demoLogSeeded) return;

  demoLogSeeded = true;
  let time = Date.now() - 45 * 60 * 1000;

  for (let index = 0; index < 160; index += 1) {
    time += randomInt(700, 5000);
    demoLogBuffer.push(makeLogEntry(time));
  }
}

/**
 * @param {number} lines
 * @returns {{ time: number, priority: number, msg: string }[]}
 */
function demoLog(lines) {
  seedDemoLog();

  const append = 1 + Math.floor(Math.random() * 3);
  for (let index = 0; index < append; index += 1) {
    demoLogBuffer.push(makeLogEntry(Date.now()));
  }

  if (demoLogBuffer.length > 800) {
    demoLogBuffer = demoLogBuffer.slice(-800);
  }

  return demoLogBuffer.slice(-Math.max(1, Math.min(lines || 400, 1000)));
}

/**
 * @param {string} config
 * @returns {{ values: Record<string, unknown> }}
 */
function uci(config) {
  if (config === 'system') {
    return {
      values: {
        hostname: HOSTNAME,
        description: 'Synthetic demo router',
        notes: '',
        timezone: 'UTC0',
        zonename: 'UTC',
        clock_timestyle: '0',
        clock_hourcycle: '',
        log_size: '64',
        log_proto: 'udp',
        ntp: {
          enabled: '1',
          enable_server: '0',
          interface: '',
          use_dhcp: '1',
          server: ['0.ntp.example.net', '1.ntp.example.net'],
        },
      },
    };
  }

  if (config === 'network') {
    return {
      values: {
        lan: { proto: 'static', ipaddr: `${LAN_PREFIX}.1`, netmask: '255.255.255.0' },
        wan: { proto: 'dhcp' },
        wan6: { proto: 'dhcpv6' },
        globals: {
          ula_prefix: ULA_PREFIX,
          packet_steering: '1',
          steering_flows: '128',
        },
      },
    };
  }

  if (config === 'dhcp') {
    return {
      values: {
        '@dnsmasq[0]': {
          server: ['127.0.0.1#5053', '/example.com/'],
          doh_server: '127.0.0.1#5053',
        },
        lan: { ra: 'server', dhcpv6: 'server' },
      },
    };
  }

  if (config === 'attendedsysupgrade') {
    return {
      values: {
        client: { login_check_for_upgrades: '1' },
      },
    };
  }

  if (config === 'firewall') {
    if (!demoFirewall) {
      const kind = Math.random();
      const offload =
        kind > 0.66
          ? { flow_offloading: '1', flow_offloading_hw: '1' }
          : kind > 0.33
            ? { flow_offloading: '1', flow_offloading_hw: '0' }
            : {};

      demoFirewall = {
        values: {
          '@defaults[0]': {
            input: 'REJECT',
            output: 'ACCEPT',
            forward: 'REJECT',
            syn_flood: '1',
            ...offload,
          },
        },
      };
    }

    return demoFirewall;
  }

  return { values: {} };
}

/**
 * @returns {{ username: string, values: Record<string, unknown> } | null}
 */
export function demoSession() {
  return demoLoggedIn ? { username: 'demo', values: {} } : null;
}

/**
 * @param {string} username
 * @returns {void}
 */
export function demoLogin(username) {
  demoLoggedIn = true;
  try {
    localStorage.setItem('mana-demo-user', username);
  } catch {
    /* no persistence */
  }
}

/**
 * @returns {void}
 */
export function demoLogout() {
  demoLoggedIn = false;
}

/**
 * @returns {Promise<void>}
 */
export async function demoDelay() {
  await delay();
}

/**
 * @template T
 * @param {string} object
 * @param {string} method
 * @param {Record<string, unknown>} [params]
 * @returns {Promise<T>}
 */
export async function demoCall(object, method, params = {}) {
  await delay();

  if (object === 'system' && method === 'board') return /** @type {T} */ (board());
  if (object === 'system' && method === 'info') return /** @type {T} */ (info());
  if (object === 'network.interface' && method === 'dump') {
    return /** @type {T} */ ({ interface: interfaces() });
  }
  if (object === 'network.interface' && method === 'status') {
    const name = params.interface;
    const found = interfaces().find((iface) => iface.interface === name) ?? interfaces()[1];
    return /** @type {T} */ (found);
  }
  if (object === 'session' && method === 'get') {
    return /** @type {T} */ ({ values: { username: demoSession()?.username ?? 'demo' } });
  }
  if (object === 'luci' && method === 'getFeatures') {
    return /** @type {T} */ ({ apk: true, firewall4: true, wifi: false, dnsmasq: true });
  }
  if (object === 'luci' && method === 'getTimezones') {
    return /** @type {T} */ ({
      UTC: { tzstring: 'UTC0' },
      'America/Argentina/Buenos_Aires': { tzstring: 'ART3' },
      'America/New_York': { tzstring: 'EST5EDT' },
      'Europe/Madrid': { tzstring: 'CET-1CEST,M3.5.0,M10.5.0/3' },
      'Europe/Berlin': { tzstring: 'CET-1CEST,M3.5.0,M10.5.0/3' },
    });
  }
  if (object === 'luci' && method === 'getUnixtime') {
    return /** @type {T} */ ({ result: Math.floor(Date.now() / 1000) });
  }
  if (object === 'luci' && method === 'getConntrackList') {
    return /** @type {T} */ (conntrackList());
  }
  if (object === 'luci-rpc' && method === 'getDHCPLeases') {
    return /** @type {T} */ (dhcpLeases());
  }
  if (object === 'luci-rpc' && method === 'getNetworkDevices') {
    return /** @type {T} */ ({
      'br-lan': {
        name: 'br-lan',
        type: 'bridge',
        up: true,
        carrier: true,
        mac: DEVICE_MACS[0],
        mtu: 1500,
        stats: {
          rx_bytes: randomInt(1_000_000_000, 200_000_000_000),
          tx_bytes: randomInt(1_000_000_000, 500_000_000_000),
          rx_packets: randomInt(1_000_000, 400_000_000),
          tx_packets: randomInt(1_000_000, 400_000_000),
        },
      },
      'eth0.2': {
        name: 'eth0.2',
        type: 'vlan',
        up: true,
        carrier: true,
        mac: DEVICE_MACS[1],
        mtu: 1500,
        stats: {
          rx_bytes: randomInt(1_000_000_000, 90_000_000_000),
          tx_bytes: randomInt(1_000_000_000, 20_000_000_000),
          rx_packets: randomInt(1_000_000, 100_000_000),
          tx_packets: randomInt(1_000_000, 50_000_000),
        },
      },
      lo: {
        name: 'lo',
        type: 'loopback',
        up: true,
        carrier: true,
        mac: DEVICE_MACS[2],
        mtu: 65536,
        stats: { rx_bytes: 4_294_967, tx_bytes: 4_294_967, rx_packets: 0, tx_packets: 0 },
      },
    });
  }
  if (object === 'luci.https-dns-proxy' && method === 'getProviders') {
    return /** @type {T} */ ({
      'https-dns-proxy': [
        {
          title: 'Example DNS',
          template: 'https://dns.example.net/dns-query',
          bootstrap_dns: '192.0.2.1',
        },
        {
          title: 'Example Filtered',
          template: 'https://{option}.example.net/dns-query',
          bootstrap_dns: '192.0.2.2',
          params: {
            option: {
              description: 'Variant',
              type: 'select',
              options: [
                { value: 'family', description: 'Family' },
                { value: 'unfiltered', description: 'Unfiltered' },
              ],
              default: 'family',
            },
          },
        },
      ],
    });
  }
  if (object === 'luci.https-dns-proxy' && method === 'getInitStatus') {
    return /** @type {T} */ ({
      'https-dns-proxy': {
        enabled: true,
        running: true,
        version: '2.1.0',
        force_dns_active: true,
        force_dns_ports: [53, 853],
      },
    });
  }
  if (object === 'luci.dashboard.temperature' && method === 'read') {
    return /** @type {T} */ ({
      components: { cpu: 'CPU', soc: 'SoC' },
      status: 'ok',
      age_ms: 1200,
      sensors: [
        {
          id: 'demo/cpu',
          category: 'cpu',
          priority: 3,
          label: 'Demo CPU',
          celsius: 44 + Math.random() * 18,
        },
        {
          id: 'demo/soc',
          category: 'soc',
          priority: 1,
          label: 'Demo SoC',
          celsius: 40 + Math.random() * 16,
        },
      ],
      id: 'demo',
      now: Date.now(),
      step: 10000,
      slots: 30,
      samples: [],
    });
  }
  if (object === 'luci.wireguard' && method === 'getWgInstances') {
    return /** @type {T} */ (wireGuard());
  }
  if (object === 'log' && method === 'read') {
    return /** @type {T} */ ({
      log: demoLog(Number(params.lines) || 400),
    });
  }
  if (object === 'rc' && method === 'list') {
    return /** @type {T} */ ({ sysntpd: { enabled: 1, running: true } });
  }
  if (object === 'uci' && method === 'get') {
    return /** @type {T} */ (uci(String(params.config ?? '')));
  }
  if (object === 'file' && method === 'list') {
    const path = String(params.path ?? '');

    if (path.startsWith('/usr/share/ddns/')) {
      return /** @type {T} */ ({
        entries: [
          'cloudflare.com',
          'ddnsservice.org',
          'dynv6.com',
          'freedns.afraid.org',
          'no-ip.com',
        ].map((name) => ({ name: `${name}.json`, type: 'file' })),
      });
    }

    return /** @type {T} */ ({ entries: [] });
  }
  if (object === 'file' && method === 'read') {
    if (String(params.path ?? '') === '/usr/share/ddns/list') {
      return /** @type {T} */ ({
        data: [
          'afraid.org',
          'cloudflare.com',
          'ddns.com.br',
          'desec.io',
          'dnspod.cn',
          'ddnsservice.org',
          'dyn.com',
          'dynv6.com',
          'easydns.com',
          'freedns.afraid.org',
          'godaddy.com',
          'hetzner.com',
          'inwx.de',
          'namecheap.com',
          'njalla.com',
          'no-ip.com',
          'ovh.com',
          'porkbun.com',
          'regfish.de',
          'selfhost.de',
          'spdns.de',
          'strato.com',
          'zoneedit.com',
        ].join('\n'),
      });
    }

    return /** @type {T} */ ({ data: '' });
  }

  throw new Error(`demo: método sin mock ${object}.${method}`);
}
