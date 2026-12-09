import van from './vendor/van.js';
import { loginView } from './components/login.js';
import { placeholderPage } from './components/service-page.js';
import { shell } from './components/shell.js';
import { splash } from './components/splash.js';
import { getSession, login, logout } from './lib/auth.js';
import { initI18n, lang, t } from './lib/i18n.js';
import { refreshMs } from './lib/refresh.js';
import { initRouter, route } from './lib/router.js';
import { loadBoard, loadFeatures, resetSystem } from './lib/system.js';
import { initTheme } from './lib/theme.js';
import { dashboard } from './routes/dashboard.js';
import { connectionsPage } from './routes/network-connections.js';
import { trafficPage } from './routes/network-traffic.js';
import { firewallPage } from './routes/firewall.js';
import { adblockRoute } from './routes/adblock.js';
import { chronyRoute } from './routes/chrony.js';
import { ddnsRoute } from './routes/ddns.js';
import { dohRoute } from './routes/doh.js';
import { systemLogPage } from './routes/system-log.js';
import { wireguardRoute } from './routes/wireguard.js';

const { div } = van.tags;

/** @type {import('./vendor/van.js').State<import('./lib/auth.js').SessionInfo | null>} */
const session = van.state(null);
const booting = van.state(true);

/**
 * @returns {Node}
 */
function renderRoute() {
  if (route.val === '/') return dashboard();
  if (route.val === '/logs') return systemLogPage();
  if (route.val === '/network') return connectionsPage();
  if (route.val === '/network/traffic') return trafficPage();
  if (route.val === '/network/firewall') return firewallPage();
  if (route.val === '/adblock') return adblockRoute();
  if (route.val === '/chrony') return chronyRoute();
  if (route.val === '/ddns') return ddnsRoute();
  if (route.val === '/dns') return dohRoute();
  if (route.val === '/wireguard') return wireguardRoute();

  return div(placeholderPage(t('dashboard.unknown')));
}

/**
 * @returns {Promise<void>}
 */
async function afterLogin() {
  await Promise.allSettled([loadBoard(), loadFeatures()]);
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
}

/** @returns {void} */
function startHeartbeat() {
  let timer = 0;

  const tick = () => {
    if (!document.hidden) document.dispatchEvent(new CustomEvent('mana:refresh'));
  };

  const schedule = () => {
    if (timer) window.clearTimeout(timer);

    timer = window.setTimeout(() => {
      tick();
      schedule();
    }, refreshMs.val);
  };

  // Re-schedule whenever the user picks another interval.
  van.derive(() => {
    refreshMs.val;
    schedule();
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      tick();
      schedule();
    }
  });
}

/**
 * @returns {Promise<void>}
 */
async function boot() {
  initTheme();
  initI18n();
  initRouter();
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
