// @ts-check

import van from '../vendor/van.js';
import { markDemoChange, refreshChanges } from './changes.js';
import { demoMode } from './demo.js';
import { routerHost } from './host.js';
import { call } from './rpc.js';

export const WG_CONFIG = 'network';
export const WG_CLIENT_DNS = '10.8.0.1';

/**
 * @typedef {object} WgPeer
 * @property {string} key
 * @property {string} description
 * @property {string} publicKey
 * @property {string} privateKey
 * @property {string} presharedKey
 * @property {string[]} allowedIps
 * @property {string} endpointHost
 * @property {string} endpointPort
 * @property {string} keepalive
 *
 * @typedef {object} WgInterface
 * @property {string} key
 * @property {string} name
 * @property {string} privateKey
 * @property {string} publicKey
 * @property {string} listenPort
 * @property {string[]} addresses
 * @property {boolean} up
 */

export const wgLoaded = van.state(false);
/** @type {import('../vendor/van.js').State<string>} */
export const wgError = van.state('');
/** @type {import('../vendor/van.js').State<WgInterface | null>} */
export const wgInterface = van.state(null);
/** @type {import('../vendor/van.js').State<WgPeer[]>} */
export const wgPeers = van.state([]);
/** @type {import('../vendor/van.js').State<Record<string, any>>} */
export const wgRuntime = van.state({});
/** @type {import('../vendor/van.js').State<string>} */
export const wgVersion = van.state('');

/** @returns {Promise<void>} */
async function refreshVersion() {
  if (demoMode) {
    if (!wgVersion.val) {
      const year = 2021 + Math.floor(Math.random() * 5);
      const month = String(1 + Math.floor(Math.random() * 12)).padStart(2, '0');
      const day = String(1 + Math.floor(Math.random() * 28)).padStart(2, '0');
      wgVersion.val = `1.0.${year}${month}${day}`;
    }
    return;
  }

  try {
    const reply = await call('file', 'exec', {
      command: '/usr/bin/wg',
      params: ['--version'],
    });
    const match = String(reply?.stdout ?? '').match(/v([0-9][^\s]*)/);
    wgVersion.val = match ? match[1] : '';
  } catch {
    wgVersion.val = '';
  }
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function text(value) {
  if (Array.isArray(value)) return text(value[0]);
  return value == null ? '' : String(value);
}

/**
 * @param {unknown} value
 * @returns {string[]}
 */
function list(value) {
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  if (value == null || value === '') return [];
  return [String(value)];
}

/** @returns {Promise<void>} */
async function refreshRuntime() {
  if (demoMode) return;

  try {
    const reply = await call('luci.wireguard', 'getWgInstances');
    wgRuntime.val = reply ?? {};
  } catch {
    wgRuntime.val = {};
  }
}

/**
 * @param {boolean} [force]
 * @returns {Promise<void>}
 */
export async function loadWireguard(force = false) {
  if (wgLoaded.val && !force) return;

  // The demo has no UCI WireGuard interface until the user creates one.
  // Keep the in-memory demo interface when a peer save asks for a refresh.
  if (demoMode && force && wgInterface.val) return;

  wgError.val = '';

  try {
    await refreshVersion();

    const configReply = await call('uci', 'get', { config: WG_CONFIG });
    const values = configReply?.values ?? {};
    const interfaceEntry = Object.entries(values).find(
      ([, value]) =>
        value &&
        typeof value === 'object' &&
        /** @type {Record<string, any>} */ (value).proto === 'wireguard',
    );

    if (!interfaceEntry) {
      wgInterface.val = null;
      wgPeers.val = [];
      wgLoaded.val = true;
      return;
    }

    const [key, raw] = interfaceEntry;
    const config = /** @type {Record<string, any>} */ (raw);
    let publicKey = '';

    if (config.private_key) {
      try {
        const keys = await call('luci.wireguard', 'getPublicAndPrivateKeyFromPrivate', {
          privkey: text(config.private_key),
        });
        publicKey = text(keys?.keys?.pub);
      } catch {
        publicKey = '';
      }
    }

    let up = false;
    try {
      const dump = await call('network.interface', 'dump');
      const iface = (dump?.interface ?? []).find(
        (/** @type {Record<string, any>} */ item) =>
          item.interface === key || item['.name'] === key,
      );
      up = Boolean(iface?.up);
    } catch {
      // Status is cosmetic.
    }

    wgInterface.val = {
      key,
      name: key,
      privateKey: text(config.private_key),
      publicKey,
      listenPort: text(config.listen_port),
      addresses: list(config.addresses),
      up,
    };

    wgPeers.val = Object.entries(values)
      .filter(([peerKey, value]) => {
        if (peerKey === key || !value || typeof value !== 'object') return false;
        const peer = /** @type {Record<string, any>} */ (value);
        return (
          'public_key' in peer &&
          (peerKey.startsWith('@wireguard_peer[') ||
            'allowed_ips' in peer ||
            'preshared_key' in peer)
        );
      })
      .map(([peerKey, value]) => {
        const peer = /** @type {Record<string, any>} */ (value);
        return {
          key: peerKey,
          description: text(peer.description),
          publicKey: text(peer.public_key),
          privateKey: text(peer.private_key),
          presharedKey: text(peer.preshared_key),
          allowedIps: list(peer.allowed_ips),
          endpointHost: text(peer.endpoint_host),
          endpointPort: text(peer.endpoint_port),
          keepalive: text(peer.persistent_keepalive) || '25',
        };
      });

    await refreshRuntime();
    wgLoaded.val = true;
  } catch (error) {
    wgError.val = error instanceof Error ? error.message : String(error);
  }
}

/**
 * @param {WgPeer} peer
 * @returns {Promise<void>}
 */
export async function saveWireguardPeer(peer) {
  const values = {
    description: peer.description.trim(),
    public_key: peer.publicKey.trim(),
    ...(peer.privateKey.trim() ? { private_key: peer.privateKey.trim() } : {}),
    ...(peer.presharedKey.trim() ? { preshared_key: peer.presharedKey.trim() } : {}),
    allowed_ips: peer.allowedIps,
    ...(peer.endpointHost.trim() ? { endpoint_host: peer.endpointHost.trim() } : {}),
    ...(peer.endpointPort.trim() ? { endpoint_port: peer.endpointPort.trim() } : {}),
    persistent_keepalive: peer.keepalive.trim() || '25',
    route_allowed_ips: '1',
  };

  if (demoMode) {
    const lines = peer.key
      ? [
          `uci set network.${peer.key}.description='${peer.description}'`,
          `uci set network.${peer.key}.public_key='${peer.publicKey}'`,
          `uci set network.${peer.key}.allowed_ips='${peer.allowedIps.join(' ')}'`,
          `uci set network.${peer.key}.persistent_keepalive='${peer.keepalive}'`,
        ]
      : [
          `uci add network wireguard_peer # =${peer.description}`,
          `uci set network.@wireguard_peer[-1].public_key='${peer.publicKey}'`,
          `uci set network.@wireguard_peer[-1].allowed_ips='${peer.allowedIps.join(' ')}'`,
          `uci set network.@wireguard_peer[-1].persistent_keepalive='${peer.keepalive}'`,
        ];

    const next = peer.key
      ? wgPeers.val.map((item) => (item.key === peer.key ? peer : item))
      : [...wgPeers.val, { ...peer, key: `demo_peer_${wgPeers.val.length}` }];
    wgPeers.val = next;
    markDemoChange(WG_CONFIG, lines);
    return;
  }

  if (peer.key) {
    await call('uci', 'set', {
      config: WG_CONFIG,
      section: peer.key,
      values,
    });
  } else {
    await call('uci', 'add', {
      config: WG_CONFIG,
      type: 'wireguard_peer',
      values,
    });
  }

  await refreshChanges();
}

/**
 * @param {string} key
 * @returns {Promise<void>}
 */
export async function deleteWireguardPeer(key) {
  if (demoMode) {
    wgPeers.val = wgPeers.val.filter((peer) => peer.key !== key);
    markDemoChange(WG_CONFIG, [`uci del network.${key}`]);
    return;
  }

  await call('uci', 'delete', { config: WG_CONFIG, section: key });
  await refreshChanges();
}

/**
 * Create the single WireGuard interface managed by mana.
 *
 * @param {{ name: string, listenPort: string, address: string }} input
 * @returns {Promise<void>}
 */
export async function createWireguardInterface(input) {
  const keys = await generateWireguardKeys();
  const values = {
    proto: 'wireguard',
    private_key: keys.priv,
    listen_port: input.listenPort.trim() || '51820',
    addresses: [input.address.trim() || '10.8.0.1/24'],
  };

  if (demoMode) {
    wgInterface.val = {
      key: input.name.trim() || 'wg0',
      name: input.name.trim() || 'wg0',
      privateKey: keys.priv,
      publicKey: keys.pub,
      listenPort: values.listen_port,
      addresses: values.addresses,
      up: false,
    };
    wgPeers.val = [];

    const name = input.name.trim() || 'wg0';
    markDemoChange(WG_CONFIG, [
      `uci add network interface # =${name}`,
      `uci set network.${name}.proto='wireguard'`,
      `uci set network.${name}.listen_port='${values.listen_port}'`,
      `uci set network.${name}.addresses='${values.addresses.join(' ')}'`,
    ]);
    wgLoaded.val = true;
    return;
  }

  await call('uci', 'add', {
    config: WG_CONFIG,
    type: 'interface',
    name: input.name.trim() || 'wg0',
    values,
  });
  await refreshChanges();
  await loadWireguard(true);
}

/**
 * Bring the interface up or down with netifd, the same way LuCI's interface
 * page does.
 *
 * @param {'start' | 'stop' | 'restart'} action
 * @returns {Promise<void>}
 */
export async function runWireguardAction(action) {
  const iface = wgInterface.val;
  if (!iface) return;

  if (demoMode) {
    await new Promise((resolve) => setTimeout(resolve, 450));
    wgInterface.val = { ...iface, up: action !== 'stop' };
    return;
  }

  if (action !== 'start') {
    await call('file', 'exec', { command: '/sbin/ifdown', params: [iface.key] });
  }

  if (action !== 'stop') {
    await call('file', 'exec', { command: '/sbin/ifup', params: [iface.key] });
  }

  await new Promise((resolve) => setTimeout(resolve, 700));
  await loadWireguard(true);
}

/** @returns {Promise<{ priv: string, pub: string }>} */
export async function generateWireguardKeys() {
  const reply = await call('luci.wireguard', 'generateKeyPair');
  return {
    priv: text(reply?.keys?.priv),
    pub: text(reply?.keys?.pub),
  };
}

/** @returns {Promise<string>} */
export async function generateWireguardPsk() {
  const reply = await call('luci.wireguard', 'generatePsk');
  return text(reply?.psk);
}

/**
 * @param {WgPeer} peer
 * @returns {Record<string, any> | null}
 */
export function peerRuntime(peer) {
  const instance = wgInterface.val ? wgRuntime.val[wgInterface.val.key] : null;
  const peers = Array.isArray(instance?.peers) ? instance.peers : [];
  return (
    peers.find(
      (/** @type {Record<string, any>} */ item) =>
        item.public_key === peer.publicKey,
    ) ?? null
  );
}

/**
 * Client configuration for a peer. Allowed IPs are the client's tunnel
 * addresses, so editing them changes the generated QR.
 *
 * @param {WgPeer} peer
 * @param {string} endpointHost
 * @returns {string}
 */
export function peerConfig(peer, endpointHost) {
  const iface = wgInterface.val;
  if (!iface?.publicKey || !peer.privateKey || !peer.allowedIps.length) return '';

  const addresses = peer.allowedIps.map((item) => item.split('/')[0]).join(', ');
  const endpoint = `${endpointHost || routerHost()}:${iface.listenPort || '51820'}`;

  return [
    '[Interface]',
    `PrivateKey = ${peer.privateKey}`,
    `Address = ${addresses}`,
    `DNS = ${WG_CLIENT_DNS}`,
    '',
    '[Peer]',
    `PublicKey = ${iface.publicKey}`,
    peer.presharedKey ? `PresharedKey = ${peer.presharedKey}` : '',
    `Endpoint = ${endpoint}`,
    'AllowedIPs = 0.0.0.0/0, ::/0',
    `PersistentKeepalive = ${peer.keepalive || '25'}`,
  ]
    .filter((line) => line !== '')
    .join('\n');
}
