// @ts-check

/**
 * @typedef {object} Client
 * @property {string} id
 * @property {string} name
 * @property {string} ip
 * @property {string} mac
 * @property {string} [publicKey]
 * @property {'wired' | 'vpn'} connection
 * @property {boolean} online
 * @property {number} [rx]
 * @property {number} [tx]
 * @property {number} [handshake]
 * @property {number} [expires]
 */

/**
 * @param {any} reply
 * @returns {Client[]}
 */
export function clientsFromLeases(reply) {
  const leases = Array.isArray(reply?.dhcp_leases4)
    ? reply.dhcp_leases4
    : Array.isArray(reply?.dhcp_leases)
      ? reply.dhcp_leases
      : Array.isArray(reply?.leases)
        ? reply.leases
        : [];
  const now = Date.now() / 1000;

  return leases.map((/** @type {any} */ lease) => {
    const ip = String(lease.ipaddr ?? lease.ip ?? '—');
    const mac = String(lease.macaddr ?? lease.mac ?? '—');
    const expires = Number(lease.expires ?? 0);

    return {
      id: mac !== '—' ? mac.toLowerCase() : ip,
      name: String(lease.hostname ?? ip),
      ip,
      mac,
      connection: 'wired',
      online: !expires || expires > now,
      expires,
    };
  });
}

/**
 * @param {any} instances
 * @returns {Client[]}
 */
export function peersFromWireGuard(instances) {
  const now = Date.now() / 1000;
  /** @type {Client[]} */
  const clients = [];

  for (const instance of Object.values(instances ?? {})) {
    const peers = /** @type {any} */ (instance)?.peers;

    if (!Array.isArray(peers)) continue;

    for (const peer of peers) {
      const allowed = Array.isArray(peer.allowed_ips) ? peer.allowed_ips[0] : '';
      const publicKey = String(peer.public_key ?? '').trim();
      const handshake = Number(peer.latest_handshake ?? 0);
      const rx = Number(peer.transfer_rx ?? 0);
      const tx = Number(peer.transfer_tx ?? 0);

      clients.push({
        id: publicKey || String(allowed).split('/')[0] || String(peer.name ?? '—'),
        name:
          String(peer.name ?? '').trim() ||
          (publicKey ? `${publicKey.slice(0, 10)}…` : '—'),
        ip: String(allowed).split('/')[0] || '—',
        mac: '—',
        publicKey: publicKey || undefined,
        connection: 'vpn',
        online: handshake > 0 && now - handshake < 180,
        rx,
        tx,
        handshake,
      });
    }
  }

  return clients;
}

/**
 * @param {Client[]} wired
 * @param {Client[]} vpn
 * @returns {Client[]}
 */
export function mergeClients(wired, vpn) {
  return [...wired, ...vpn].sort((a, b) => a.name.localeCompare(b.name));
}
