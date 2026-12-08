import van from './vendor/van.js';
import { loginView } from './components/login.js';
import { servicePage, placeholderPage } from './components/service-page.js';
import { shell } from './components/shell.js';
import { splash } from './components/splash.js';
import { getSession, login, logout } from './lib/auth.js';
import { initAliases } from './lib/aliases.js';
import { refreshChanges, resetChanges } from './lib/changes.js';
import { initI18n, lang, t } from './lib/i18n.js';
import { initRouter, route } from './lib/router.js';
import {
  SERVICES,
  SSH_SERVICE,
  ensurePackagesFresh,
  loadInstalledPackages,
} from './lib/services.js';
import { loadBoard, loadFeatures, resetSystem } from './lib/system.js';
import { initTheme } from './lib/theme.js';
import { dashboard } from './routes/dashboard.js';
import { adminPage } from './routes/admin.js';
import { flashPage } from './routes/flash.js';
import { rebootPage } from './routes/reboot.js';
import { dnsPage } from './routes/network-dns.js';
import { firewallPage } from './routes/firewall.js';
import { adblockRoute } from './routes/adblock.js';
import { chronyRoute } from './routes/chrony.js';
import { ddnsRoute } from './routes/ddns.js';
import { dohRoute } from './routes/doh.js';
import { wireguardRoute } from './routes/wireguard.js';
import { sshRoute } from './routes/ssh.js';

const { div } = van.tags;

/** @type {import('./vendor/van.js').State<import('./lib/auth.js').SessionInfo | null>} */
const session = van.state(null);
const booting = van.state(true);

/**
 * @returns {Node}
 */
function renderRoute() {
  if (route.val === '/') return dashboard();
  if (route.val === '/network') return dnsPage();
  if (route.val === '/network/dns') return dnsPage();
  if (route.val === '/network/firewall') return firewallPage();
  if (route.val === '/admin') return adminPage();
  if (route.val === '/flash') return flashPage();
  if (route.val === '/reboot') return rebootPage();
  if (route.val === '/adblock') {
    void ensurePackagesFresh();
    return adblockRoute();
  }
  if (route.val === '/chrony') {
    void ensurePackagesFresh();
    return chronyRoute();
  }
  if (route.val === '/ddns') {
    void ensurePackagesFresh();
    return ddnsRoute();
  }
  if (route.val === '/dns') {
    void ensurePackagesFresh();
    return dohRoute();
  }
  if (route.val === '/wireguard') {
    void ensurePackagesFresh();
    return wireguardRoute();
  }
  if (route.val === SSH_SERVICE.path) {
    void ensurePackagesFresh();
    return sshRoute();
  }

  const service = SERVICES.find((item) => item.path === route.val);

  if (service) {
    void ensurePackagesFresh();
    return servicePage(service);
  }

  return div(
    placeholderPage(t('dashboard.unknown')),
  );
}

/**
 * @returns {Promise<void>}
 */
async function afterLogin() {
  await Promise.allSettled([
    loadBoard(),
    loadFeatures(),
    loadInstalledPackages(),
    refreshChanges(),
  ]);
}

/**
 * @param {string} username
 * @param {string} password
 * @returns {Promise<void>}
 */
async function handleLogin(username, password) {
  await login(username, password);

  const info = await getSession();
  if (!info) throw new Error('The router did not return a session.');

  session.val = info;
  await afterLogin();
}

/**
 * @returns {Promise<void>}
 */
async function handleLogout() {
  await logout();
  session.val = null;
  resetSystem();
  resetChanges();
}

/** @returns {void} */
function startHeartbeat() {
  const tick = () => {
    if (!document.hidden) document.dispatchEvent(new CustomEvent('mana:refresh'));
  };

  window.setInterval(tick, 4000);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;

    tick();

    const current = route.val;
    const serviceRoute =
      SERVICES.some((item) => item.path === current) || current === SSH_SERVICE.path;

    if (serviceRoute) void ensurePackagesFresh();
  });
}

/**
 * @returns {Promise<void>}
 */
async function boot() {
  initTheme();
  initI18n();
  initRouter();
  initAliases();
  startHeartbeat();

  try {
    session.val = await getSession();
  } catch {
    session.val = null;
  } finally {
    booting.val = false;
  }

  if (session.val) await afterLogin();
}

const root = document.getElementById('app');

if (!root) throw new Error('Missing #app element.');

van.add(root, () => {
  // Reading lang.val makes the whole view re-render when the language changes.
  lang.val;

  if (booting.val) return splash();
  if (session.val) return shell(session.val, handleLogout, renderRoute);

  return loginView({ onSubmit: handleLogin });
});

void boot();
