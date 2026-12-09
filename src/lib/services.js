// @ts-check

/**
 * Read-only service catalogue.
 *
 * mana never installs, removes, starts, stops or reconfigures a service. Each
 * entry only describes a page: where it lives, its title and the icon used by
 * the sidebar and the page header.
 *
 * @typedef {object} Service
 * @property {string} id
 * @property {string} path
 * @property {string} title
 * @property {string} icon
 * @property {string} description
 * @property {string} config
 * @property {string} classic
 */

/** @type {Service[]} */
export const SERVICES = [
  {
    id: 'ddns',
    path: '/ddns',
    title: 'service.ddns.title',
    icon: 'globe',
    description: 'service.ddns.description',
    config: 'ddns',
    classic: 'admin/services/ddns',
  },
  {
    id: 'dns',
    path: '/dns',
    title: 'service.dns.title',
    icon: 'system',
    description: 'service.dns.description',
    config: 'https-dns-proxy',
    classic: 'admin/services/https-dns-proxy',
  },
  {
    id: 'wireguard',
    path: '/wireguard',
    title: 'service.wireguard.title',
    icon: 'network',
    description: 'service.wireguard.description',
    config: 'network',
    classic: 'admin/network/wireguard',
  },
  {
    id: 'adblock',
    path: '/adblock',
    title: 'service.adblock.title',
    icon: 'firewall',
    description: 'service.adblock.description',
    config: 'adblock-fast',
    classic: 'admin/services/adblock-fast',
  },
  {
    id: 'chrony',
    path: '/chrony',
    title: 'service.chrony.title',
    icon: 'clock',
    description: 'service.chrony.description',
    config: 'chrony',
    classic: 'admin/services/chrony',
  },
];

/**
 * @param {string} id
 * @returns {Service | undefined}
 */
export function serviceById(id) {
  return SERVICES.find((service) => service.id === id);
}
