import van from '../vendor/van.js';
import { t } from '../lib/i18n.js';

const { div, span } = van.tags;
const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * @param {string} tag
 * @param {Record<string, string | number>} attrs
 * @returns {SVGElement}
 */
function el(tag, attrs) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    node.setAttribute(key, String(value));
  }
  return node;
}

/**
 * @param {number} x
 * @param {number} y
 * @param {string} text
 * @param {string} [className]
 * @returns {SVGTextElement}
 */
function label(x, y, text, className = 'topo-label') {
  const node = el('text', { x, y, class: className });
  node.textContent = text;
  return node;
}

/**
 * @param {string} name
 * @param {number} limit
 * @returns {string}
 */
function shortName(name, limit = 13) {
  return name.length > limit ? `${name.slice(0, limit - 1)}…` : name;
}

/**
 * @param {{ wanAddress: string, lanClients: import('../lib/clients.js').Client[], vpnPeers: import('../lib/clients.js').Client[] }} props
 * @returns {HTMLElement}
 */
export function topology(props) {
  const svg = el('svg', {
    viewBox: '0 0 720 380',
    class: 'topo',
    role: 'img',
    'aria-label': t('dashboard.topology'),
  });

  const add = (/** @type {SVGElement} */ node) => svg.appendChild(node);

  // Internet
  add(el('rect', { x: 300, y: 18, width: 120, height: 34, rx: 10, class: 'topo-node wan' }));
  add(label(360, 40, 'Internet', 'topo-label center'));
  add(el('line', { x1: 360, y1: 52, x2: 360, y2: 120, class: 'topo-line wan' }));
  add(label(372, 92, props.wanAddress || '—', 'topo-sub'));

  // Router
  add(el('circle', { cx: 360, cy: 150, r: 28, class: 'topo-node router' }));
  add(el('rect', { x: 348, y: 143, width: 24, height: 14, rx: 4, class: 'topo-router-body' }));
  add(el('line', { x1: 352, y1: 143, x2: 348, y2: 134, class: 'topo-line router' }));
  add(el('line', { x1: 368, y1: 143, x2: 372, y2: 134, class: 'topo-line router' }));
  add(label(360, 200, 'mana', 'topo-label center'));

  // Branches
  add(el('line', { x1: 338, y1: 172, x2: 220, y2: 228, class: 'topo-line lan' }));
  add(el('line', { x1: 382, y1: 172, x2: 500, y2: 228, class: 'topo-line vpn' }));

  add(el('circle', { cx: 220, cy: 250, r: 22, class: 'topo-node lan' }));
  add(label(220, 255, 'LAN', 'topo-label center'));
  add(label(220, 292, String(props.lanClients.length), 'topo-sub center'));

  add(el('circle', { cx: 500, cy: 250, r: 22, class: 'topo-node vpn' }));
  add(label(500, 255, 'WG', 'topo-label center'));
  add(label(500, 292, String(props.vpnPeers.length), 'topo-sub center'));

  const lanSlots = [70, 150, 270, 350];
  const vpnSlots = [450, 530, 610];

  const lan = props.lanClients.slice(0, lanSlots.length);
  const vpn = props.vpnPeers.slice(0, vpnSlots.length);

  lan.forEach((client, index) => {
    const x = lanSlots[index];
    const group = el('g', {});
    const title = el('title', {});
    title.textContent = client.name;
    group.appendChild(title);
    group.appendChild(el('line', { x1: 220, y1: 272, x2: x, y2: 316, class: 'topo-line lan soft' }));
    group.appendChild(el('circle', { cx: x, cy: 330, r: 14, class: 'topo-node lan' }));
    group.appendChild(label(x, 334, client.name.slice(0, 1).toUpperCase(), 'topo-initial center'));
    add(group);
  });

  vpn.forEach((client, index) => {
    const x = vpnSlots[index];
    const group = el('g', {});
    const title = el('title', {});
    title.textContent = client.name;
    group.appendChild(title);
    group.appendChild(el('line', { x1: 500, y1: 272, x2: x, y2: 316, class: 'topo-line vpn soft' }));
    group.appendChild(el('circle', { cx: x, cy: 330, r: 14, class: 'topo-node vpn' }));
    group.appendChild(label(x, 334, client.name.slice(0, 1).toUpperCase(), 'topo-initial center'));
    add(group);
  });

  return div(
    { class: 'topo-wrap' },
    svg,
    div(
      { class: 'topo-legend' },
      span(span({ class: 'lg wan' }), t('dashboard.legendWan')),
      span(span({ class: 'lg lan' }), t('dashboard.legendLan')),
      span(span({ class: 'lg vpn' }), t('dashboard.legendVpn')),
    ),
  );
}
