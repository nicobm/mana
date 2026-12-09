import van from '../vendor/van.js';
import { t } from '../lib/i18n.js';

const { div, span } = van.tags;
const SVG_NS = 'http://www.w3.org/2000/svg';
const PER_ROW = 3;
const ROW_GAP = 108;
const FIRST_ROW_Y = 372;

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
 * Text that is too wide is compressed to a fixed width so neighbouring labels
 * never overlap.
 *
 * @param {number} x
 * @param {number} y
 * @param {string} text
 * @param {number} maxWidth
 * @param {string} className
 * @param {number} compressAfter
 * @returns {SVGTextElement}
 */
function fitText(x, y, text, maxWidth, className, compressAfter = 16) {
  const node = label(x, y, text, className);

  if (text.length > compressAfter) {
    node.setAttribute('textLength', String(maxWidth));
    node.setAttribute('lengthAdjust', 'spacingAndGlyphs');
  }

  return node;
}

/**
 * @param {string} name
 * @param {number} limit
 * @returns {string}
 */
function shortName(name, limit = 20) {
  return name.length > limit ? `${name.slice(0, limit - 1)}…` : name;
}

/**
 * @param {import('../lib/clients.js').Client[]} clients
 * @param {Record<string, string>} aliases
 * @returns {{ key: string, name: string, ip: string, connection: string }[]}
 */
function deviceList(clients, aliases) {
  return clients.map((client) => ({
    key: client.id,
    name: aliases[client.id] || client.name,
    ip: client.ip,
    connection: client.connection,
  }));
}

/**
 * @param {{ wanAddress: string, lanClients: import('../lib/clients.js').Client[], vpnPeers: import('../lib/clients.js').Client[], aliases?: Record<string, string> }} props
 * @returns {HTMLElement}
 */
export function topology(props) {
  const aliases = props.aliases ?? {};
  const lanDevices = deviceList(props.lanClients, aliases);
  const vpnDevices = deviceList(props.vpnPeers, aliases);
  const rows = Math.max(
    1,
    Math.ceil(lanDevices.length / PER_ROW),
    Math.ceil(vpnDevices.length / PER_ROW),
  );
  const height = Math.max(540, FIRST_ROW_Y + (rows - 1) * ROW_GAP + 80);
  const svg = el('svg', {
    viewBox: `0 0 960 ${height}`,
    class: 'topo',
    role: 'img',
    'aria-label': t('dashboard.topology'),
  });

  const add = (/** @type {SVGElement} */ node) => svg.appendChild(node);

  // Internet
  add(el('rect', { x: 410, y: 20, width: 140, height: 40, rx: 12, class: 'topo-node wan' }));
  add(label(480, 45, 'Internet', 'topo-label center'));
  add(el('line', { x1: 480, y1: 60, x2: 480, y2: 150, class: 'topo-line wan' }));
  add(label(492, 112, props.wanAddress || '—', 'topo-sub'));

  // Router
  add(el('circle', { cx: 480, cy: 180, r: 30, class: 'topo-node router' }));
  add(el('rect', { x: 467, y: 172, width: 26, height: 15, rx: 4, class: 'topo-router-body' }));
  add(el('line', { x1: 471, y1: 172, x2: 466, y2: 161, class: 'topo-line router' }));
  add(el('line', { x1: 489, y1: 172, x2: 494, y2: 161, class: 'topo-line router' }));
  add(label(480, 232, 'mana', 'topo-label center'));

  // Branches
  add(el('line', { x1: 456, y1: 203, x2: 276, y2: 270, class: 'topo-line lan' }));
  add(el('line', { x1: 504, y1: 203, x2: 684, y2: 270, class: 'topo-line vpn' }));

  addBranch(add, 250, 295, 'LAN', lanDevices.length, lanDevices, 'lan');
  addBranch(add, 710, 295, 'WG', vpnDevices.length, vpnDevices, 'vpn');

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

/**
 * @param {(node: SVGElement) => void} add
 * @param {number} hubX
 * @param {number} hubY
 * @param {string} hubLabel
 * @param {number} total
 * @param {{ name: string, ip: string }[]} devices
 * @param {'lan' | 'vpn'} kind
 * @returns {void}
 */
function addBranch(add, hubX, hubY, hubLabel, total, devices, kind) {
  add(el('circle', { cx: hubX, cy: hubY, r: 24, class: `topo-node ${kind}` }));
  add(
    label(
      hubX,
      hubY + 5,
      `${hubLabel} ${total}`,
      'topo-label center',
    ),
  );

  const gap = 120;

  devices.forEach((device, index) => {
    const row = Math.floor(index / PER_ROW);
    const rowItems = devices.slice(row * PER_ROW, row * PER_ROW + PER_ROW);
    const rowWidth = (rowItems.length - 1) * gap;
    const startX = hubX - rowWidth / 2;
    const x = startX + (index % PER_ROW) * gap;
    const y = FIRST_ROW_Y + row * ROW_GAP;
    const group = el('g', {});

    const title = el('title', {});
    title.textContent = `${device.name} · ${device.ip}`;
    group.appendChild(title);
    group.appendChild(
      el('line', {
        x1: hubX,
        y1: hubY + 24,
        x2: x,
        y2: y,
        class: `topo-line ${kind} soft`,
      }),
    );
    group.appendChild(el('circle', { cx: x, cy: y, r: 17, class: `topo-node ${kind}` }));
    group.appendChild(
      label(
        x,
        y + 4,
        (device.name.trim()[0] || '?').toUpperCase(),
        'topo-initial center',
      ),
    );
    group.appendChild(fitText(x, y + 34, shortName(device.name), 112, 'topo-device center', 16));
    group.appendChild(fitText(x, y + 49, device.ip, 112, 'topo-ip center', 18));
    add(group);
  });
}
