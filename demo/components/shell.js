import van from '../vendor/van.js';
import { changesBar } from './changes-bar.js';
import { changesDialog } from './changes-dialog.js';
import { icon } from './icons.js';
import { languageToggle } from './language-toggle.js';
import { themeToggle } from './theme-toggle.js';
import { changesOpen, pendingCount, refreshChanges } from '../lib/changes.js';
import { demoMode } from '../lib/demo.js';
import { t } from '../lib/i18n.js';
import { route } from '../lib/router.js';
import {
  SERVICES,
  SSH_SERVICE,
  clearInstallLog,
  installLog,
  isInstalled,
} from '../lib/services.js';
import { board } from '../lib/system.js';

const { div, span, a, button, header, aside, nav, main, b, small, pre } = van.tags;

const STATUS_NAV = [
  { path: '/', label: 'nav.overview', icon: 'overview' },
];

const NETWORK_NAV = [
  { path: '/network/dns', label: 'dnsPage.title', icon: 'globe' },
  { path: '/network/firewall', label: 'fw.title', icon: 'firewall' },
];

const SYSTEM_NAV = [
  { path: '/admin', label: 'nav.admin', icon: 'lock' },
  { path: '/flash', label: 'nav.flash', icon: 'packages' },
  { path: '/reboot', label: 'nav.reboot', icon: 'refresh' },
  { path: '/ssh', label: 'nav.ssh', icon: 'terminal', service: SSH_SERVICE },
];

/**
 * @param {{ path: string, label: string, icon: string, service?: import('../lib/services.js').Service }} item
 * @param {() => void} closeMenu
 * @returns {HTMLAnchorElement}
 */
function navLink(item, closeMenu) {
  return a(
    {
      href: `#${item.path}`,
      class: () => `nav-link${route.val === item.path ? ' active' : ''}`,
      onclick: closeMenu,
    },
    icon(/** @type {any} */ (item.icon), 18),
    span(item.service ? t(item.service.title) : t(item.label)),
    item.service
      ? span({
          class: () => `svc-state${isInstalled(item.service) ? ' ok' : ''}`,
          title: () => (isInstalled(item.service) ? t('nav.installed') : t('nav.notInstalled')),
        })
      : null,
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
          navLink(
            { path: service.path, label: service.title, icon: service.icon, service },
            closeMenu,
          ),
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
    button(
      {
        class: 'changes-trigger',
        type: 'button',
        title: t('changes.title'),
        onclick: () => {
          void refreshChanges();
          changesOpen.val = true;
        },
      },
      icon('logs', 16),
      span({ class: 'changes-trigger-label' }, t('changes.button')),
      span(
        {
          class: 'changes-trigger-count',
          style: () => (pendingCount.val ? '' : 'display:none'),
        },
        () => String(pendingCount.val),
      ),
    ),
    span(
      { class: () => `pill${demoMode ? ' demo' : ''}` },
      span({ class: 'dot' }),
      demoMode ? t('topbar.demo') : t('topbar.sessionActive'),
    ),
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

/** @returns {HTMLElement} */
function installLogPanel() {
  const body = pre({ class: 'install-log-body' }, () => installLog.val?.text ?? '');

  // Follow the output like a terminal unless the reader scrolled up.
  van.derive(() => {
    void installLog.val?.text;

    if (!installLog.val) return;

    queueMicrotask(() => {
      if (
        body.isConnected &&
        body.scrollHeight - body.scrollTop - body.clientHeight < 48
      ) {
        body.scrollTop = body.scrollHeight;
      }
    });
  });

  return div(
    {
      class: () => `install-log-panel${installLog.val?.error ? ' error' : ''}`,
      style: () => (installLog.val ? '' : 'display:none'),
      role: 'status',
    },
    div(
      { class: 'install-log-head' },
      b(() => installLog.val?.title ?? ''),
      button(
        {
          class: 'icon-btn',
          type: 'button',
          'aria-label': t('common.close'),
          onclick: clearInstallLog,
        },
        icon('close', 15),
      ),
    ),
    body,
    div(
      {
        class: 'install-log-status',
        style: () => (installLog.val?.running ? '' : 'display:none'),
      },
      span({ class: 'spinner small' }),
      t('service.installRunning'),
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
    () => changesBar(),
    installLogPanel(),
    changesDialog(),
  );
}
