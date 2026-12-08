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
    load: [randomInt(1, 90) / 100, randomInt(1, 60) / 100, randomInt(1, 40) / 100],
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
      statistics: { rx_bytes: 4_294_967, tx_bytes: 4_294_967 },
    },
    {
      interface: 'lan',
      up: true,
      proto: 'static',
      device: 'br-lan',
      uptime: up,
      'ipv4-address': [{ address: `${LAN_PREFIX}.1`, mask: 24 }],
      statistics: { rx_bytes: randomInt(1_000_000_000, 200_000_000_000), tx_bytes: randomInt(1_000_000_000, 500_000_000_000) },
    },
    {
      interface: 'wan',
      up: true,
      proto: 'dhcp',
      device: 'eth0.2',
      uptime: up - 42,
      'ipv4-address': [{ address: WAN_IP, mask: 24 }],
      statistics: { rx_bytes: randomInt(1_000_000_000, 90_000_000_000), tx_bytes: randomInt(1_000_000_000, 20_000_000_000) },
    },
    {
      interface: 'wan6',
      up: true,
      proto: 'dhcpv6',
      device: 'eth0.2',
      uptime: up - 40,
      'ipv6-address': [{ address: '2001:db8::2', mask: 64 }],
      statistics: { rx_bytes: randomInt(100_000_000, 8_000_000_000), tx_bytes: randomInt(10_000_000, 2_000_000_000) },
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

function wireGuard() {
  const now = Math.floor(Date.now() / 1000);

  return {};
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
  if (object === 'luci' && method === 'setLocaltime') {
    return /** @type {T} */ ({ result: 0 });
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
  if (object === 'luci.https-dns-proxy' && method === 'setInitAction') {
    return /** @type {T} */ ({ result: true });
  }
  if (object === 'luci.wireguard' && method === 'getWgInstances') {
    return /** @type {T} */ (wireGuard());
  }
  if (object === 'luci.wireguard' && method === 'generatePsk') {
    return /** @type {T} */ ({ psk: `${randomToken(43)}=` });
  }
  if (object === 'luci.wireguard' && method === 'generateKeyPair') {
    return /** @type {T} */ ({
      keys: {
        priv: randomWireguardKey(),
        pub: randomWireguardKey(),
      },
    });
  }
  if (object === 'luci.wireguard' && method === 'getPublicAndPrivateKeyFromPrivate') {
    return /** @type {T} */ ({
      keys: {
        priv: String(params.privkey ?? ''),
        pub: randomWireguardKey(),
      },
    });
  }
  if (object === 'system' && method === 'reboot') return /** @type {T} */ ({});
  if (object === 'rc' && method === 'list') {
    return /** @type {T} */ ({ sysntpd: { enabled: 1, running: true } });
  }
  if (object === 'rc' && method === 'init') return /** @type {T} */ ({ result: true });
  if (object === 'system' && method === 'validate_firmware_image') {
    return /** @type {T} */ ({});
  }
  if (object === 'uci' && method === 'get') {
    return /** @type {T} */ (uci(String(params.config ?? '')));
  }
  if (object === 'uci' && (method === 'set' || method === 'apply')) return /** @type {T} */ ({});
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
  if (object === 'file' && method === 'exec') {
    return /** @type {T} */ ({ code: 0, stdout: '', stderr: '' });
  }

  throw new Error(`demo: método sin mock ${object}.${method}`);
}
