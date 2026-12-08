import van from './vendor/van.js';

const {
  div,
  span,
  a,
  button,
  section,
  header,
  aside,
  nav,
  main,
  h1,
  h2,
  p,
  b,
  small,
  dl,
  dt,
  dd,
  table,
  thead,
  tbody,
  tr,
  th,
  td,
  i,
} = van.tags;

/* ------------------------------------------------------------------ */
/* Icons: static SVG, no library and no dynamic innerHTML.              */
/* ------------------------------------------------------------------ */

const SVG_NS = 'http://www.w3.org/2000/svg';

const ICONS = {
  spark:
    '<path d="M12 2.8l1.9 5.5 5.5 1.9-5.5 1.9L12 17.6l-1.9-5.5L4.6 10.2l5.5-1.9L12 2.8z"/>',
  overview:
    '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  network:
    '<circle cx="12" cy="5" r="2.5"/><circle cx="5" cy="19" r="2.5"/><circle cx="19" cy="19" r="2.5"/><path d="M12 7.5V12M12 12H5v4.5M12 12h7v4.5"/>',
  firewall:
    '<path d="M12 3l7 3v5c0 4.6-3 7.7-7 10-4-2.3-7-5.4-7-10V6l7-3z"/><path d="M9 12l2 2 4-4"/>',
  system:
    '<rect x="7" y="7" width="10" height="10" rx="2"/><path d="M9.5 3v4M14.5 3v4M9.5 17v4M14.5 17v4M3 9.5h4M3 14.5h4M17 9.5h4M17 14.5h4"/>',
  packages:
    '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>',
  logs:
    '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h6M9 16h6"/>',
  sun:
    '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>',
  auto:
    '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" stroke="none"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 6"/><path d="M20 5v6h-6"/>',
  globe:
    '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.4 3.8 5.5 3.8 9S14.5 18.6 12 21c-2.5-2.4-3.8-5.5-3.8-9S9.5 5.4 12 3z"/>',
  plug:
    '<path d="M9 3v5M15 3v5M7 8h10v3a5 5 0 0 1-5 5 5 5 0 0 1-5-5V8z"/><path d="M12 16v5"/>',
  memory:
    '<rect x="3" y="7" width="18" height="10" rx="2"/><path d="M7 11v2M11 11v2M15 11v2M19 11v2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  external:
    '<path d="M14 4h6v6M20 4l-9 9"/><path d="M19 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4"/>',
  'arrow-down': '<path d="M12 4v16M6 14l6 6 6-6"/>',
  'arrow-up': '<path d="M12 20V4M6 10l6-6 6 6"/>',
};

function icon(name, size = 18) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = ICONS[name] ?? '';
  return svg;
}

/* ------------------------------------------------------------------ */
/* Fake data: the same ER605 used by the mana demo.                    */
/* ------------------------------------------------------------------ */

const board = {
  model: 'TP-Link ER605 v2',
  hostname: 'er605-demo',
  system: 'OpenWrt 25.12.6 r33311-2a2f5c1e0b',
  kernel: '6.6.119',
  release: 'OpenWrt 25.12.6',
  target: 'ramips/mt7621',
};

const BOOT_MS = Date.now() - (6 * 86400 + 14 * 3600 + 9 * 60) * 1000;

const uptime = van.state(Math.floor((Date.now() - BOOT_MS) / 1000));
const loading = van.state(false);
const load = van.state([0.08, 0.06, 0.03]);
const memTotal = 256 * 1024 * 1024;
const memUsed = van.state(84 * 1024 * 1024);

setInterval(() => {
  uptime.val = Math.floor((Date.now() - BOOT_MS) / 1000);
}, 1000);

const interfaces = [
  {
    name: 'loopback',
    device: 'lo',
    up: true,
    proto: 'static',
    address: '127.0.0.1/8',
    rx: 4_294_967,
    tx: 4_294_967,
    offset: 0,
  },
  {
    name: 'lan',
    device: 'br-lan',
    up: true,
    proto: 'static',
    address: '198.51.100.1/24',
    rx: 148_926_301_184,
    tx: 412_316_663_808,
    offset: 0,
  },
  {
    name: 'wan',
    device: 'eth0.2',
    up: true,
    proto: 'dhcp',
    address: '203.0.113.42/24',
    rx: 84_213_116_928,
    tx: 12_884_901_888,
    offset: -42,
  },
  {
    name: 'wan6',
    device: 'eth0.2',
    up: true,
    proto: 'dhcpv6',
    address: '2001:db8::2/64',
    rx: 6_442_450_944,
    tx: 912_680_960,
    offset: -40,
  },
  {
    name: 'guest',
    device: 'br-guest',
    up: false,
    proto: 'static',
    address: '192.0.2.1/24',
    rx: 0,
    tx: 0,
    offset: 0,
  },
];

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */

function formatUptime(total) {
  const seconds = Math.max(0, Math.floor(total));
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function formatBytes(bytes) {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '0 B';

  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** index;
  const digits = index === 0 || value >= 10 ? 0 : 1;

  return `${value.toFixed(digits)} ${units[index]}`;
}

function percent(part, total) {
  if (!total) return 0;
  return Math.min(100, Math.max(0, Math.round((part / total) * 100)));
}

function formatPercent(part, total) {
  return `${percent(part, total)}%`;
}

/* ------------------------------------------------------------------ */
/* Theme: follows the system by default, auto is available.            */
/* ------------------------------------------------------------------ */

const THEME_KEY = 'vanjs-theme';
const systemDark = van.state(window.matchMedia('(prefers-color-scheme: dark)').matches);

window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (event) => {
  systemDark.val = event.matches;
});

function readTheme() {
  try {
    const value = localStorage.getItem(THEME_KEY);
    if (value === 'light' || value === 'dark' || value === 'auto') return value;
  } catch {
    /* no persistence */
  }
  return 'light';
}

const theme = van.state(readTheme());

function resolveTheme(mode) {
  if (mode === 'auto') return systemDark.val ? 'dark' : 'light';
  return mode;
}

// Effect: runs again when the mode or the system theme changes.
van.derive(() => {
  const resolved = resolveTheme(theme.val);
  document.documentElement.dataset.theme = resolved;
  document.documentElement.style.colorScheme = resolved;

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', resolved === 'dark' ? '#081214' : '#eef2f2');

  try {
    localStorage.setItem(THEME_KEY, theme.val);
  } catch {
    /* no persistence */
  }
});

function themeButton(mode, iconName, label) {
  return button(
    {
      type: 'button',
      class: () => `seg${theme.val === mode ? ' active' : ''}`,
      'aria-label': label,
      title: label,
      onclick: () => {
        theme.val = mode;
      },
    },
    icon(iconName, 16),
  );
}

function themeToggle() {
  return div(
    { class: 'segmented', role: 'group', 'aria-label': 'Tema' },
    themeButton('auto', 'auto', 'Tema automático'),
    themeButton('light', 'sun', 'Tema claro'),
    themeButton('dark', 'moon', 'Tema oscuro'),
  );
}

/* ------------------------------------------------------------------ */
/* Hash router: ~10 lines, no dependency.                              */
/* ------------------------------------------------------------------ */

const route = van.state(location.hash.slice(1) || '/');
const menuOpen = van.state(false);

window.addEventListener('hashchange', () => {
  route.val = location.hash.slice(1) || '/';
  menuOpen.val = false;
});

const SERVICES = [
  {
    path: '/ddns',
    title: 'DDNS',
    icon: 'globe',
    pkg: 'luci-app-ddns',
    classic: 'admin/services/ddns',
    description: 'Mantené tu hostname de DuckDNS apuntando a la IP pública del router.',
    installed: van.state(true),
    installing: van.state(false),
    summary: [
      ['Proveedor', 'duckdns.org'],
      ['Hostname', 'example.duckdns.org'],
      ['Última actualización', 'hace 3 minutos'],
      ['Estado', 'activo'],
    ],
  },
  {
    path: '/dns',
    title: 'DNS cifrado',
    icon: 'system',
    pkg: 'luci-app-https-dns-proxy',
    classic: 'admin/services/https-dns-proxy',
    description: 'DNS over HTTPS con un resolver configurable.',
    installed: van.state(true),
    installing: van.state(false),
    summary: [
      ['Proveedor', 'Resolver DoH'],
      ['Endpoint', 'doh.example.net'],
      ['Puerto local', '5053'],
      ['Estado', 'activo'],
    ],
  },
  {
    path: '/wireguard',
    title: 'WireGuard',
    icon: 'network',
    pkg: 'luci-proto-wireguard',
    classic: 'admin/network/wireguard',
    description: 'VPN de acceso remoto con un par por dispositivo.',
    installed: van.state(true),
    installing: van.state(false),
    summary: [
      ['Interfaz', 'wg0'],
      ['Puerto', '53320'],
      ['Pares', '3'],
      ['Estado', 'activo'],
    ],
  },
  {
    path: '/adblock',
    title: 'AdBlock',
    icon: 'firewall',
    pkg: 'luci-app-adblock-fast',
    classic: 'admin/services/adblock-fast',
    description: 'Bloqueo de publicidad y trackers con listas Hagezi.',
    installed: van.state(false),
    installing: van.state(false),
    summary: [
      ['Lista', 'Hagezi Pro'],
      ['Estado', 'activo'],
    ],
  },
];

const NAV = [
  {
    label: 'General',
    items: [
      { path: '/', label: 'Resumen', icon: 'overview' },
      { path: '/network', label: 'Red', icon: 'network' },
      { path: '/firewall', label: 'Firewall', icon: 'firewall' },
    ],
  },
  {
    label: 'Servicios',
    items: SERVICES.map((service) => ({
      path: service.path,
      label: service.title,
      icon: service.icon,
      service,
    })),
  },
  {
    label: 'Sistema',
    items: [
      { path: '/system', label: 'Sistema', icon: 'system' },
      { path: '/packages', label: 'Paquetes', icon: 'packages' },
      { path: '/logs', label: 'Registro', icon: 'logs' },
    ],
  },
];

const TITLES = {
  ...Object.fromEntries(SERVICES.map((service) => [service.path, service.title])),
  '/network': 'Red',
  '/firewall': 'Firewall',
  '/system': 'Sistema',
  '/packages': 'Paquetes',
  '/logs': 'Registro',
};

/* ------------------------------------------------------------------ */
/* Actions                                                             */
/* ------------------------------------------------------------------ */

function refresh() {
  if (loading.val) return;

  loading.val = true;

  setTimeout(() => {
    load.val = [
      0.04 + Math.random() * 0.1,
      0.03 + Math.random() * 0.08,
      0.02 + Math.random() * 0.05,
    ];
    memUsed.val = (80 + Math.floor(Math.random() * 20)) * 1024 * 1024;
    loading.val = false;
  }, 650);
}

function installService(service) {
  if (service.installing.val) return;

  service.installing.val = true;

  // In real mana:
  //   call('file', 'exec', {
  //     command: '/usr/libexec/package-manager-call',
  //     params: ['install', service.pkg],
  //   })
  // and then the package list is read again.
  setTimeout(() => {
    service.installed.val = true;
    service.installing.val = false;
  }, 900);
}

/* ------------------------------------------------------------------ */
/* Components                                                          */
/* ------------------------------------------------------------------ */

function sidebar() {
  return aside(
    { class: () => `sidebar${menuOpen.val ? ' open' : ''}` },
    div(
      { class: 'brand' },
      div({ class: 'brand-mark' }, icon('spark', 21)),
      div(div({ class: 'brand-name' }, 'mana'), div({ class: 'brand-sub' }, 'router ui')),
    ),
    nav(
      { class: 'nav', 'aria-label': 'Principal' },
      NAV.map((group) =>
        div(
          { class: 'nav-group' },
          div({ class: 'nav-label' }, group.label),
          group.items.map((item) =>
            a(
              {
                href: `#${item.path}`,
                class: () => `nav-link${route.val === item.path ? ' active' : ''}`,
              },
              icon(item.icon, 18),
              span(item.label),
              item.service
                ? span({
                    class: () => `svc-state${item.service.installed.val ? ' ok' : ''}`,
                    title: () => (item.service.installed.val ? 'Instalado' : 'No instalado'),
                  })
                : null,
            ),
          ),
        ),
      ),
    ),
    div(
      { class: 'sidebar-foot' },
      a({ class: 'classic-link', href: '/cgi-bin/luci/' }, icon('external', 15), 'LuCI clásica'),
      span({ class: 'version' }, 'vanjs spike'),
    ),
  );
}

function topbar() {
  return header(
    { class: 'topbar' },
    button(
      {
        class: 'icon-btn burger',
        type: 'button',
        'aria-label': 'Abrir menú',
        onclick: () => {
          menuOpen.val = !menuOpen.val;
        },
      },
      icon('menu', 19),
    ),
    div(
      { class: 'router-id' },
      b(board.hostname),
      small(`${board.model} · ${board.release}`),
    ),
    div({ class: 'topbar-spacer' }),
    span({ class: 'pill demo' }, span({ class: 'dot' }), 'Demo'),
    themeToggle(),
    div(
      { class: 'user-chip' },
      span({ class: 'avatar' }, 'R'),
      span({ class: 'user-name' }, 'root'),
    ),
  );
}

function refreshButton() {
  return button(
    { class: 'btn', type: 'button', onclick: refresh, disabled: () => loading.val },
    icon('refresh', 16),
    () => (loading.val ? 'Actualizando…' : 'Actualizar'),
  );
}

function pageHead(breadcrumb, title, sub, action) {
  return div(
    { class: 'page-head' },
    div(
      div({ class: 'breadcrumb' }, breadcrumb),
      h1({ class: 'page-title' }, title),
      p({ class: 'page-sub' }, sub),
    ),
    action,
  );
}

function tiles() {
  return div(
    { class: 'tiles' },
    section(
      { class: 'tile' },
      div({ class: 'tile-k' }, icon('globe', 15), 'Internet'),
      div({ class: 'tile-v ok' }, 'En línea'),
      div({ class: 'tile-sub mono' }, '203.0.113.42/24'),
    ),
    section(
      { class: 'tile' },
      div({ class: 'tile-k' }, icon('network', 15), 'Interfaces'),
      div({ class: 'tile-v' }, '4', small(' / 5')),
      div({ class: 'meter' }, i({ style: 'width:80%' })),
    ),
    section(
      { class: 'tile' },
      div({ class: 'tile-k' }, icon('system', 15), 'Carga'),
      div({ class: 'tile-v mono' }, () => load.val[0].toFixed(2)),
      div({ class: 'tile-sub' }, 'promedio de 1 min'),
    ),
    section(
      { class: 'tile' },
      div({ class: 'tile-k' }, icon('memory', 15), 'Memoria'),
      div({ class: 'tile-v' }, () => formatPercent(memUsed.val, memTotal)),
      div(
        { class: 'meter' },
        i({ style: () => `width:${percent(memUsed.val, memTotal)}%` }),
      ),
      div(
        { class: 'tile-sub' },
        () => `${formatBytes(memUsed.val)} de ${formatBytes(memTotal)}`,
      ),
    ),
    section(
      { class: 'tile' },
      div({ class: 'tile-k' }, icon('clock', 15), 'Encendido'),
      div({ class: 'tile-v' }, () => formatUptime(uptime.val)),
      div({ class: 'tile-sub' }, 'desde el último arranque'),
    ),
  );
}

function ifaceRow(iface) {
  return tr(
    td(
      div(
        { class: 'iface-name' },
        span({ class: 'iface-icon' }, icon('plug', 16)),
        span(b({ class: 'mono' }, iface.name), small({ class: 'mono' }, iface.device)),
      ),
    ),
    td(
      span(
        { class: `badge ${iface.up ? 'ok' : 'off'}` },
        span({ class: 'dot' }),
        iface.up ? 'activa' : 'caída',
      ),
    ),
    td(iface.proto),
    td({ class: 'mono' }, iface.address),
    td(
      div(
        { class: 'traffic' },
        span(icon('arrow-down', 13), formatBytes(iface.rx)),
        span(icon('arrow-up', 13), formatBytes(iface.tx)),
      ),
    ),
    td(
      { class: 'muted' },
      iface.up ? () => formatUptime(uptime.val + iface.offset) : '—',
    ),
  );
}

function interfacesPanel() {
  return section(
    { class: 'panel interfaces-panel' },
    div(
      { class: 'panel-h' },
      h2('Interfaces'),
      span({ class: 'sub' }, '4 activas de 5'),
    ),
    div(
      { class: 'table-wrap' },
      table(
        thead(
          tr(
            th('Interfaz'),
            th('Estado'),
            th('Protocolo'),
            th('Dirección'),
            th('Tráfico'),
            th('Activa desde'),
          ),
        ),
        tbody(interfaces.map(ifaceRow)),
      ),
    ),
  );
}

function routerPanel() {
  return section(
    { class: 'panel' },
    div({ class: 'panel-h' }, h2('Este router')),
    div(
      { class: 'panel-b' },
      div(
        { class: 'router-hero' },
        div({ class: 'router-icon' }, icon('network', 22)),
        div(b(board.model), small({ class: 'mono' }, board.hostname)),
      ),
      dl(
        { class: 'kv' },
        dt('Modelo'),
        dd(board.model),
        dt('Sistema'),
        dd(board.system),
        dt('Kernel'),
        dd({ class: 'mono' }, board.kernel),
        dt('Firmware'),
        dd(board.release),
        dt('Target'),
        dd({ class: 'mono' }, board.target),
        dt('Carga'),
        dd({ class: 'mono' }, () => load.val.map((value) => value.toFixed(2)).join('  ')),
        dt('Memoria'),
        dd(() => `${formatPercent(memUsed.val, memTotal)} usada`),
      ),
    ),
  );
}

function dashboard() {
  return div(
    pageHead('General', 'Resumen', board.release, refreshButton()),
    tiles(),
    div({ class: 'dashboard-grid' }, interfacesPanel(), routerPanel()),
  );
}

function placeholder(title) {
  return div(
    pageHead('General', title, 'Esta pantalla todavía no está migrada.'),
    section(
      { class: 'panel' },
      div(
        { class: 'empty tall' },
        icon('system', 26),
        p('Mientras tanto podés usar la versión clásica de LuCI.'),
        a(
          { class: 'btn', href: '/cgi-bin/luci/' },
          `Abrir ${title} en LuCI`,
          icon('external', 15),
        ),
      ),
    ),
  );
}

function serviceMissing(service) {
  return section(
    { class: 'panel' },
    div(
      { class: 'service-missing' },
      div({ class: 'service-icon' }, icon(service.icon, 30)),
      h2(`${service.title} no está instalado`),
      p(
        'Instalá ',
        span({ class: 'service-package' }, service.pkg),
        ' para administrarlo desde mana.',
      ),
      div(
        { class: 'install-row' },
        button(
          {
            class: 'btn primary',
            type: 'button',
            disabled: () => service.installing.val,
            onclick: () => installService(service),
          },
          icon('packages', 16),
          () => (service.installing.val ? 'Instalando…' : `Instalar ${service.pkg}`),
        ),
        a(
          { class: 'btn', href: '/cgi-bin/luci/admin/system/package-manager' },
          'Abrir gestor de paquetes',
          icon('external', 15),
        ),
      ),
      p(
        { class: 'service-note' },
        'En este spike la instalación es simulada. En mana real se usa el RPC de apk de LuCI.',
      ),
    ),
  );
}

function serviceInstalled(service) {
  return section(
    { class: 'panel' },
    div(
      { class: 'panel-h' },
      h2('Resumen'),
      span({ class: 'badge ok' }, span({ class: 'dot' }), 'instalado'),
    ),
    div(
      { class: 'panel-b' },
      div(
        { class: 'service-head' },
        div({ class: 'service-icon' }, icon(service.icon, 26)),
        div(b(service.title), small({ class: 'mono' }, service.pkg)),
        span({ class: 'badge ok' }, span({ class: 'dot' }), 'activo'),
      ),
      dl(
        { class: 'kv' },
        ...service.summary.flatMap(([key, value]) => [dt(key), dd(value)]),
      ),
      div(
        { class: 'install-row' },
        a(
          { class: 'btn', href: `/cgi-bin/luci/${service.classic}` },
          'Configurar en LuCI',
          icon('external', 15),
        ),
      ),
      p(
        { class: 'service-note' },
        'Vista de solo lectura en el spike. La edición completa viene en la próxima iteración.',
      ),
    ),
  );
}

function servicePage(service) {
  return div(
    pageHead('Servicios', service.title, service.description),
    () => (service.installed.val ? serviceInstalled(service) : serviceMissing(service)),
  );
}

function content() {
  if (route.val === '/') return dashboard();

  const service = SERVICES.find((item) => item.path === route.val);
  if (service) return servicePage(service);

  return placeholder(TITLES[route.val] ?? 'No encontrada');
}

/* ------------------------------------------------------------------ */
/* Mount                                                               */
/* ------------------------------------------------------------------ */

const app = div(
  { class: 'app' },
  sidebar(),
  () =>
    menuOpen.val
      ? button({
          class: 'scrim',
          type: 'button',
          'aria-label': 'Cerrar menú',
          onclick: () => {
            menuOpen.val = false;
          },
        })
      : null,
  div({ class: 'main' }, topbar(), main({ class: 'content' }, content)),
);

van.add(document.getElementById('app'), app);
