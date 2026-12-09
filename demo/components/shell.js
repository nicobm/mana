import van from '../vendor/van.js';
import { diagnosticsButton, diagnosticsDialog } from './diagnostics.js';
import { icon } from './icons.js';
import { languageToggle } from './language-toggle.js';
import { refreshControl } from './refresh-control.js';
import { themeToggle } from './theme-toggle.js';
import { diagnosticsAvailable } from '../lib/diagnostics.js';
import { demoMode } from '../lib/demo.js';
import { t } from '../lib/i18n.js';
import { route } from '../lib/router.js';
import { SERVICES } from '../lib/services.js';
import { board } from '../lib/system.js';

const { div, span, a, button, header, aside, nav, main, b, small } = van.tags;

const STATUS_NAV = [
  { path: '/', label: 'nav.overview', icon: 'overview' },
];

const NETWORK_NAV = [
  { path: '/network', label: 'network.title', icon: 'network' },
  { path: '/network/traffic', label: 'traffic.title', icon: 'spark' },
  { path: '/network/firewall', label: 'fw.title', icon: 'firewall' },
];

const SYSTEM_NAV = [
  { path: '/logs', label: 'nav.logs', icon: 'logs' },
];

/**
 * @param {{ path: string, label: string, icon: string }} item
 * @param {() => void} closeMenu
 * @returns {HTMLAnchorElement}
 */
function navLink(item, closeMenu) {
  return a(
    {
      href: `#${item.path}`,
      class: () => {
        return `nav-link${route.val === item.path ? ' active' : ''}`;
      },
      onclick: closeMenu,
    },
    icon(/** @type {any} */ (item.icon), 18),
    span(t(item.label)),
  );
}

/**
 * @param {import('../vendor/van.js').State<boolean>} menuOpen
 * @param {() => void} closeMenu
 * @returns {HTMLElement}
 */
function sidebar(menuOpen, closeMenu) {
  return aside(
    { class: () => `sidebar${menuOpen.val ? ' open' : ''}` },
    div(
      { class: 'brand' },
      div({ class: 'brand-mark' }, icon('logo', 22)),
      div(div({ class: 'brand-name' }, 'mana'), div({ class: 'brand-sub' }, t('brand.sub'))),
    ),
    nav(
      { class: 'nav', 'aria-label': 'Navigation' },
      div(
        { class: 'nav-group' },
        div({ class: 'nav-label' }, t('nav.status')),
        STATUS_NAV.map((item) => navLink(item, closeMenu)),
      ),
      div(
        { class: 'nav-group' },
        div({ class: 'nav-label' }, t('nav.services')),
        SERVICES.map((service) =>
          navLink({ path: service.path, label: service.title, icon: service.icon }, closeMenu),
        ),
      ),
      div(
        { class: 'nav-group' },
        div({ class: 'nav-label' }, t('nav.network')),
        NETWORK_NAV.map((item) => navLink(item, closeMenu)),
      ),
      div(
        { class: 'nav-group' },
        div({ class: 'nav-label' }, t('nav.system')),
        SYSTEM_NAV.map((item) => navLink(item, closeMenu)),
      ),
    ),
    div(
      { class: 'sidebar-foot' },
      demoMode
        ? null
        : a(
            { class: 'classic-link', href: '/cgi-bin/luci/' },
            icon('external', 15),
            t('nav.classic'),
          ),
      span({ class: 'version' }, 'mana 0.2'),
    ),
  );
}

/**
 * @param {import('../lib/auth.js').SessionInfo} session
 * @param {() => void} onLogout
 * @param {() => void} onMenu
 * @returns {HTMLElement}
 */
function topbar(session, onLogout, onMenu) {
  return header(
    { class: 'topbar' },
    button(
      {
        class: 'icon-btn burger',
        type: 'button',
        'aria-label': t('nav.openMenu'),
        onclick: onMenu,
      },
      icon('menu', 19),
    ),
    div(
      { class: 'router-id' },
      b(() => board.val?.hostname || board.val?.model || 'Router'),
      small(() =>
        [board.val?.model, board.val?.release?.description].filter(Boolean).join(' · ') ||
        'OpenWrt',
      ),
    ),
    div({ class: 'topbar-spacer' }),
    span({ class: 'pill read-only', title: t('topbar.readOnlyHint') }, icon('lock', 13), t('topbar.readOnly')),
    span(
      { class: () => `pill${demoMode ? ' demo' : ''}` },
      span({ class: 'dot' }),
      demoMode ? t('topbar.demo') : t('topbar.sessionActive'),
    ),
    () => (diagnosticsAvailable() ? diagnosticsButton() : null),
    refreshControl({ compact: true }),
    languageToggle(),
    themeToggle(),
    div(
      { class: 'user-chip', title: session.username },
      span({ class: 'avatar' }, session.username.slice(0, 1).toUpperCase()),
      span({ class: 'user-name' }, session.username),
    ),
    button(
      {
        class: 'icon-btn',
        type: 'button',
        'aria-label': t('topbar.logout'),
        title: t('topbar.logout'),
        onclick: onLogout,
      },
      icon('logout', 18),
    ),
  );
}

/**
 * @param {import('../lib/auth.js').SessionInfo} session
 * @param {() => void} onLogout
 * @param {() => Node} renderContent
 * @returns {HTMLElement}
 */
export function shell(session, onLogout, renderContent) {
  const menuOpen = van.state(false);

  const closeMenu = () => {
    menuOpen.val = false;
  };

  return div(
    { class: 'app' },
    sidebar(menuOpen, closeMenu),
    () =>
      menuOpen.val
        ? button({
            class: 'scrim',
            type: 'button',
            'aria-label': t('nav.closeMenu'),
            onclick: closeMenu,
          })
        : null,
    div(
      { class: 'main' },
      topbar(
        session,
        onLogout,
        () => {
          menuOpen.val = !menuOpen.val;
        },
      ),
      main({ class: 'content' }, renderContent),
    ),
    diagnosticsDialog(),
  );
}
