// @ts-check

import van from '../vendor/van.js';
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

/**
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * @returns {string}
 */
function randomKey() {
  return btoa(
    String.fromCharCode(...Array.from({ length: 32 }, () => randomInt(0, 255))),
  );
}

/**
 * Synthetic peers for the static demo. Generated at runtime and never reused
 * between loads.
 *
 * @param {string} ifaceKey
 * @returns {{ iface: WgInterface, peers: WgPeer[], runtime: Record<string, any> }}
 */
function demoWireguard(ifaceKey) {
  const suffixes = ['Phone', 'Laptop', 'Tablet', 'Home', 'Travel', 'Work'];
  const count = randomInt(2, 5);
  const names = [...suffixes]
    .sort(() => Math.random() - 0.5)
    .slice(0, count)
    .map((name) => `${name} ${String.fromCharCode(65 + randomInt(0, 25))}${randomInt(10, 99)}`);
  const iface = {
    key: ifaceKey,
    name: ifaceKey,
    privateKey: randomKey(),
    publicKey: randomKey(),
    listenPort: String(53300 + randomInt(0, 99)),
    addresses: [`10.8.0.1/24`, `2001:db8:${randomInt(1, 9)}::1/64`],
    up: true,
  };
  const now = Math.floor(Date.now() / 1000);
  const peers = names.map((description, index) => {
    const ip = `10.8.0.${index + 2}`;
    return {
      key: `demo_peer_${applicationSuffix(index)}`,
      description,
      publicKey: randomKey(),
      privateKey: randomKey(),
      presharedKey: randomKey(),
      allowedIps: [`${ip}/32`],
      endpointHost: '',
      endpointPort: '',
      keepalive: '25',
    };
  });
  const runtime = {
    [ifaceKey]: {
      peers: peers.map((peer, index) => {
        const online = index === 0 ? true : Math.random() > 0.35;
        const handshake = online
          ? now - randomInt(4, 150)
          : now - randomInt(3000, 200000);
        return {
          public_key: peer.publicKey,
          allowed_ips: peer.allowedIps,
          endpoint: `203.0.113.${randomInt(2, 250)}:${randomInt(30000, 65000)}`,
          latest_handshake: handshake,
          transfer_rx: randomInt(10_000, 900_000_000),
          transfer_tx: randomInt(10_000, 400_000_000),
        };
      }),
    },
  };

  return { iface, peers, runtime };
}

/**
 * @param {number} index
 * @returns {string}
 */
function applicationSuffix(index) {
  return `p${index + 1}_${Math.random().toString(16).slice(2, 8)}`;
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
  if (wgLoaded.val && !force) {
    await refreshRuntime();
    return;
  }

  wgError.val = '';

  try {
    if (demoMode) {
      if (!wgLoaded.val) {
        const demo = demoWireguard('wg0');
        wgInterface.val = demo.iface;
        wgPeers.val = demo.peers;
        wgRuntime.val = demo.runtime;
      }
      wgLoaded.val = true;
      return;
    }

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
      wgRuntime.val = {};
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
 * @param {WgPeer} peer
 * @returns {boolean}
 */
export function peerOnline(peer) {
  const runtime = peerRuntime(peer);
  const handshake = Number(runtime?.latest_handshake ?? 0);

  return handshake > 0 && Date.now() / 1000 - handshake < 180;
}

/**
 * Client configuration for an existing peer. It is only rendered on screen:
 * mana never writes it back to the router.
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
