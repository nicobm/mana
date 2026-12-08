// @ts-check

import van from '../vendor/van.js';
import { icon } from '../components/icons.js';
import { serviceHeader, servicePage } from '../components/service-page.js';
import { demoMode } from '../lib/demo.js';
import { t } from '../lib/i18n.js';
import { routerHost } from '../lib/host.js';
import { route } from '../lib/router.js';
import { board } from '../lib/system.js';
import { call } from '../lib/rpc.js';
import {
  SSH_SERVICE,
  isInstalled,
  loadServiceConfig,
  packagesError,
  packagesLoaded,
  runInitAction,
} from '../lib/services.js';

const { div, section, span, p, a, iframe, button, input } = van.tags;

const running = van.state(false);
const actionBusy = van.state(/** @type {string | null} */ (null));
const errorMessage = van.state('');

let loaded = false;

/** @returns {string} */
function terminalUrl() {
  const values = SSH_SERVICE.values.val;
  const port = String(values.port ?? '7681');
  const host = values.bind === 'wg' ? '10.8.0.1' : routerHost();
  return `http://${host}:${port}/`;
}

/**
 * @param {boolean} [fallbackToEnable]
 * @returns {Promise<void>}
 */
async function refreshRunning(fallbackToEnable = false) {
  if (demoMode) {
    running.val = SSH_SERVICE.values.val.enabled !== false;
    return;
  }

  try {
    const reply = await call('service', 'list', { name: 'ttyd' });
    const instances = reply?.ttyd?.instances;
    running.val = Boolean(instances && Object.keys(instances).length);
  } catch {
    // Keep the last known state. Only the initial load may fall back to the
    // UCI enable flag, which is not a reliable running-state source.
    if (fallbackToEnable) {
      running.val = SSH_SERVICE.values.val.enabled !== false;
    }
  }
}

/** @returns {Promise<void>} */
async function load() {
  if (loaded) return;
  loaded = true;

  await loadServiceConfig(SSH_SERVICE);
  await refreshRunning(true);
}

/**
 * @param {'start' | 'stop' | 'restart'} action
 * @returns {Promise<void>}
 */
async function act(action) {
  if (actionBusy.val) return;

  actionBusy.val = action;
  errorMessage.val = '';

  try {
    await runInitAction('ttyd', action);
    running.val = action !== 'stop';

    if (demoMode) {
      SSH_SERVICE.values.val = {
        ...SSH_SERVICE.values.val,
        enabled: action !== 'stop',
      };
    } else {
      // Let procd settle, then correct the state if the status query is
      // allowed. On failure refreshRunning keeps the action-based state.
      window.setTimeout(() => {
        void refreshRunning();
      }, 500);
    }
  } catch (error) {
    errorMessage.val = t('ssh.actionError', {
      error: error instanceof Error ? error.message : String(error),
    });
  } finally {
    actionBusy.val = null;
  }
}

/** @type {import('../vendor/van.js').State<string[]>} */
const demoHistory = van.state(['']);
const demoInput = van.state('');

/** @returns {void} */
function focusTerminalInput() {
  const input = document.querySelector('.terminal-input');
  if (input instanceof HTMLInputElement) input.focus();
}

/** @returns {string} */
function demoPrompt() {
  return `root@${board.val?.hostname || 'OpenWrt'}:~#`;
}

/** @returns {void} */
function runDemoCommand() {
  const command = demoInput.val.trim();
  const lines = [...demoHistory.val, `${demoPrompt()} ${demoInput.val}`];

  if (command === 'clear') {
    demoHistory.val = [''];
    demoInput.val = '';
    return;
  }

  if (command === 'help') {
    lines.push('Demo commands: help, uci show, wg show, clear');
  } else if (command === 'uci show') {
    lines.push('network.wan=interface', 'network.wan.proto=dhcp', 'network.wg0=interface');
  } else if (command === 'wg show') {
    lines.push('interface: wg0', '  listening port: 51820');
  } else if (command === 'exit') {
    lines.push('Demo session: exit is disabled.');
  } else if (command) {
    lines.push(`ash: ${command.split(/\s+/)[0]}: not found`);
  }

  demoHistory.val = [...lines, ''];
  demoInput.val = '';

  queueMicrotask(() => {
    const terminal = document.querySelector('.terminal-demo');
    const input = document.querySelector('.terminal-input');
    if (terminal instanceof HTMLElement) terminal.scrollTop = terminal.scrollHeight;
    if (input instanceof HTMLInputElement) {
      input.value = '';
      input.focus();
    }
  });
}

/** @returns {HTMLElement} */
function demoTerminal() {
  window.setTimeout(focusTerminalInput, 0);

  return div(
    { class: 'terminal-wrap', onclick: focusTerminalInput },
    div(
      { class: 'terminal-demo', onclick: focusTerminalInput },
      div(
        { class: 'terminal-history' },
        div(
          { class: 'terminal-banner' },
          () => board.val?.release?.description || board.val?.system || 'OpenWrt',
        ),
        () => demoHistory.val.join('\n'),
      ),
      div(
        { class: 'terminal-line' },
        span({ class: 'terminal-prompt' }, demoPrompt()),
        input({
          class: 'terminal-input',
          type: 'text',
          value: demoInput,
          autocomplete: 'off',
          spellcheck: 'false',
          'aria-label': 'Demo terminal',
          oninput: (/** @type {Event} */ event) => {
            if (event.target instanceof HTMLInputElement) {
              demoInput.val = event.target.value;
            }
          },
          onkeydown: (/** @type {Event} */ event) => {
            if (!(event instanceof KeyboardEvent) || event.key !== 'Enter') return;
            event.preventDefault();
            runDemoCommand();
          },
        }),
      ),
    ),
  );
}

/** @returns {HTMLElement} */
function terminalView() {
  return section(
    { class: 'panel terminal-panel' },
    div(
      {
        class: 'alert',
        role: 'alert',
        style: () => (errorMessage.val ? '' : 'display:none'),
      },
      icon('alert', 16),
      span(() => errorMessage.val),
    ),
    () =>
      running.val
        ? demoMode
          ? demoTerminal()
          : div(
              { class: 'terminal-wrap' },
              iframe({
                class: 'terminal-frame',
                src: () => terminalUrl(),
                title: t(SSH_SERVICE.title),
              }),
            )
        : div(
            { class: 'terminal-off empty tall' },
            icon('terminal', 26),
            p(t('ssh.notRunning')),
            button(
              {
                class: 'btn primary',
                type: 'button',
                disabled: () => actionBusy.val !== null,
                onclick: () => act('start'),
              },
              icon('play', 16),
              t('common.start'),
            ),
          ),
    div(
      { class: 'terminal-foot' },
      a(
        {
          class: 'btn',
          href: () => terminalUrl(),
          target: '_blank',
          rel: 'noopener noreferrer',
        },
        icon('external', 15),
        t('service.openTerminal'),
      ),
    ),
  );
}

/** @returns {HTMLElement} */
export function sshPage() {
  void load();

  document.addEventListener('mana:refresh', () => {
    if (route.val === SSH_SERVICE.path && !document.hidden) void refreshRunning();
  });

  return div(
    { 'data-page': 'ssh' },
    serviceHeader({
      service: SSH_SERVICE,
      breadcrumb: t('service.systemBreadcrumb'),
      title: () => t(SSH_SERVICE.title),
      sub: () => t(SSH_SERVICE.description),
      running: () => running.val,
      statusLabel: () => (running.val ? t('common.active') : t('common.inactive')),
      actions: [
        {
          label: t('common.start'),
          icon: 'play',
          disabled: () => actionBusy.val !== null || running.val,
          onclick: () => act('start'),
        },
        {
          label: t('common.stop'),
          icon: 'stop',
          disabled: () => actionBusy.val !== null || !running.val,
          onclick: () => act('stop'),
        },
        {
          label: t('common.restart'),
          icon: 'refresh',
          disabled: () => actionBusy.val !== null || !running.val,
          onclick: () => act('restart'),
        },
      ],
    }),
    terminalView(),
  );
}

/** @returns {HTMLElement} */
export function sshRoute() {
  return div(() =>
    packagesLoaded.val && !packagesError.val && !isInstalled(SSH_SERVICE)
      ? servicePage(SSH_SERVICE)
      : sshPage(),
  );
}
