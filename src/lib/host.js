// @ts-check

/**
 * Host of the router that owns the LuCI backend.
 *
 * When mana is served by the router this is just the page host. When it runs
 * from a computer through the local proxy, `router-config.js` injects the
 * LUCI_TARGET host so QR endpoints and terminal URLs still point at the
 * router.
 *
 * @returns {string}
 */
export function routerHost() {
  const configured = /** @type {any} */ (globalThis).MANA_ROUTER_HOST;
  return typeof configured === 'string' && configured ? configured : location.hostname;
}
