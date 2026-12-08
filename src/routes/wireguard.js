// @ts-check

import van from '../vendor/van.js';
import uqr from '../vendor/uqr.js';
import { icon } from '../components/icons.js';
import { serviceHeader, servicePage } from '../components/service-page.js';
import { t } from '../lib/i18n.js';
import { routerHost } from '../lib/host.js';
import { route } from '../lib/router.js';
import { SERVICES, isInstalled, packagesError, packagesLoaded } from '../lib/services.js';
import {
  createWireguardInterface,
  deleteWireguardPeer,
  generateWireguardKeys,
  generateWireguardPsk,
  loadWireguard,
  peerConfig,
  peerRuntime,
  runWireguardAction,
  saveWireguardPeer,
  wgError,
  wgInterface,
  wgLoaded,
  wgPeers,
  wgVersion,
} from '../lib/wireguard.js';

const {
  div,
  section,
  h2,
  p,
  span,
  b,
  small,
  table,
  thead,
  tbody,
  tr,
  th,
  td,
  input,
  button,
  label,
  form,
} = van.tags;

const WG = /** @type {import('../lib/services.js').Service} */ (
  SERVICES.find((service) => service.id === 'wireguard')
);

const saving = van.state(false);
const saved = van.state('');
const errorMessage = van.state('');
/** @type {import('../vendor/van.js').State<string | null>} */
const editingKey = van.state(null);
const confirmDelete = van.state('');
const draft = van.state(/** @type {import('../lib/wireguard.js').WgPeer} */ ({
  key: '',
  description: '',
  publicKey: '',
  privateKey: '',
  presharedKey: '',
  allowedIps: [],
  endpointHost: '',
  endpointPort: '',
  keepalive: '25',
}));
const qrEndpoint = van.state('');
const allowedDraft = van.state('');

let heartbeat = false;

/** @returns {string} */
function randomListenPort() {
  return String(53300 + Math.floor(Math.random() * 100));
}

const createName = van.state('wg0');
const createPort = van.state(randomListenPort());
const createAddress = van.state('10.8.0.1/24');
const creating = van.state(false);
const createError = van.state('');
const actionBusy = van.state(/** @type {string | null} */ (null));

/**
 * @param {'start' | 'stop' | 'restart'} action
 * @returns {Promise<void>}
 */
async function act(action) {
  if (actionBusy.val) return;

  actionBusy.val = action;
  errorMessage.val = '';

  try {
    await runWireguardAction(action);
  } catch (error) {
    errorMessage.val = t('wg.actionError', {
      error: error instanceof Error ? error.message : String(error),
    });
  } finally {
    actionBusy.val = null;
  }
}

/**
 * @param {Event} event
 * @returns {Promise<void>}
 */
async function createInterface(event) {
  event.preventDefault();
  if (creating.val) return;

  creating.val = true;
  createError.val = '';

  try {
    await createWireguardInterface({
      name: createName.val,
      listenPort: createPort.val,
      address: createAddress.val,
    });
  } catch (error) {
    createError.val = t('wg.interfaceSaveError', {
      error: error instanceof Error ? error.message : String(error),
    });
  } finally {
    creating.val = false;
  }
}

/** @returns {HTMLElement} */
function createInterfacePanel() {
  return section(
    { class: 'panel' },
    div({ class: 'panel-h' }, h2(t('wg.createInterface'))),
    form(
      { class: 'panel-b', onsubmit: createInterface },
      p({ class: 'muted' }, t('wg.createInterfaceHint')),
      div(
        { class: 'form-row' },
        label({ class: 'lbl' }, t('wg.interfaceName')),
        div(
          { class: 'ctl' },
          div(
            { class: 'static-field mono', 'aria-label': t('wg.interfaceName') },
            createName,
          ),
        ),
      ),
      div(
        { class: 'form-row' },
        label({ class: 'lbl' }, t('wg.listenPort')),
        div(
          { class: 'ctl' },
          div(
            { class: 'static-field mono', 'aria-label': t('wg.listenPort') },
            createPort,
          ),
          small({ class: 'form-hint' }, t('wg.listenPortRandom')),
        ),
      ),
      div(
        { class: 'form-row' },
        label({ class: 'lbl' }, t('wg.addresses')),
        div(
          { class: 'ctl' },
          div(
            { class: 'static-field mono', 'aria-label': t('wg.addresses') },
            createAddress,
          ),
        ),
      ),
      () => (createError.val ? div({ class: 'alert' }, createError.val) : null),
      div(
        { class: 'service-actions' },
        button({ class: 'btn primary', type: 'submit', disabled: creating }, () =>
          creating.val ? t('common.saving') : t('wg.createInterface'),
        ),
      ),
    ),
  );
}

/** @returns {void} */
function startAdd() {
  editingKey.val = 'new';
  confirmDelete.val = '';
  saved.val = '';
  allowedDraft.val = nextAllowedIp();
  qrEndpoint.val = routerHost();
  draft.val = {
    key: '',
    description: '',
    publicKey: '',
    privateKey: '',
    presharedKey: '',
    allowedIps: [],
    endpointHost: '',
    endpointPort: '',
    keepalive: '25',
  };
}

/**
 * @param {string} key
 * @returns {void}
 */
function startEdit(key) {
  const peer = wgPeers.val.find((item) => item.key === key);
  if (!peer) return;

  editingKey.val = key;
  confirmDelete.val = '';
  saved.val = '';
  draft.val = { ...peer };
  allowedDraft.val = peer.allowedIps.join(', ');
  qrEndpoint.val = routerHost();
}

/** @returns {string} */
function nextAllowedIp() {
  const iface = wgInterface.val;
  const base = iface?.addresses[0]?.split('/')[0] ?? '10.8.0.1';
  const parts = base.split('.');
  const used = new Set(
    wgPeers.val.flatMap((peer) => peer.allowedIps.map((ip) => ip.split('/')[0])),
  );

  for (let index = 2; index < 255; index += 1) {
    const ip = `${parts.slice(0, 3).join('.')}.${index}`;
    if (!used.has(ip)) return `${ip}/32`;
  }

  return '10.8.0.2/32';
}

/** @returns {void} */
function cancelEdit() {
  editingKey.val = null;
  confirmDelete.val = '';
  errorMessage.val = '';
}

/**
 * @param {Event} event
 * @returns {Promise<void>}
 */
async function generateKeys(event) {
  event.preventDefault();

  try {
    const keys = await generateWireguardKeys();
    allowedDraft.val = allowedDraft.val || nextAllowedIp();
    draft.val = {
      ...draft.val,
      publicKey: keys.pub,
      privateKey: keys.priv,
    };
    const publicInput = document.querySelector('#wg-public-key');
    const privateInput = document.querySelector('#wg-private-key');
    if (publicInput instanceof HTMLInputElement) publicInput.value = keys.pub;
    if (privateInput instanceof HTMLInputElement) privateInput.value = keys.priv;
  } catch (error) {
    errorMessage.val = t('wg.keyError', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * @param {Event} event
 * @returns {Promise<void>}
 */
async function generatePsk(event) {
  event.preventDefault();

  try {
    const psk = await generateWireguardPsk();
    draft.val = { ...draft.val, presharedKey: psk };
    const inputEl = document.querySelector('#wg-psk');
    if (inputEl instanceof HTMLInputElement) inputEl.value = psk;
  } catch (error) {
    errorMessage.val = t('wg.keyError', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * @param {Event} event
 * @returns {Promise<void>}
 */
async function save(event) {
  event.preventDefault();

  if (saving.val) return;

  saving.val = true;
  errorMessage.val = '';
  saved.val = '';

  const allowedIps = allowedDraft.val
    .split(/[,\s]+/)
    .map((item) => item.trim())
    .filter(Boolean);

  if (!draft.val.publicKey.trim()) {
    errorMessage.val = t('wg.publicKeyRequired');
    saving.val = false;
    return;
  }

  if (!allowedIps.length) {
    errorMessage.val = t('wg.allowedIpsRequired');
    saving.val = false;
    return;
  }

  try {
    await saveWireguardPeer({
      ...draft.val,
      allowedIps,
    });
    await loadWireguard(true);
    saved.val = t('wg.peerSaved');
    editingKey.val = null;
  } catch (error) {
    errorMessage.val = t('wg.peerSaveError', {
      error: error instanceof Error ? error.message : String(error),
    });
  } finally {
    saving.val = false;
  }
}

/**
 * @param {string} key
 * @returns {Promise<void>}
 */
async function removePeer(key) {
  if (confirmDelete.val !== key) {
    confirmDelete.val = key;
    return;
  }

  try {
    await deleteWireguardPeer(key);
    confirmDelete.val = '';
    saved.val = t('wg.peerDeleted');
    await loadWireguard(true);
  } catch (error) {
    errorMessage.val = t('wg.peerSaveError', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/** @returns {HTMLElement} */
function qrPreview() {
  const config = peerConfig(
    { ...draft.val, allowedIps: allowedDraft.val.split(/[,\s]+/).filter(Boolean) },
    qrEndpoint.val,
  );

  if (!config) {
    return div({ class: 'wg-qr empty' }, icon('lock', 24), p(t('wg.qrUnavailable')));
  }

  try {
    const svg = uqr.renderSVG(config, {
      pixelSize: 4,
      whiteColor: '#ffffff',
      blackColor: '#000000',
    });
    const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const node = parsed.documentElement;
    return div(
      { class: 'wg-qr' },
      node,
      p({ class: 'muted' }, t('wg.qrHint')),
    );
  } catch {
    return div({ class: 'wg-qr empty' }, p(t('wg.qrUnavailable')));
  }
}

/** @returns {HTMLElement} */
function peerEditor() {
  if (editingKey.val === null) return div();

  const isNew = editingKey.val === 'new';
  const peer = draft.val;

  return section(
    { class: 'panel' },
    div({ class: 'panel-h' }, h2(t(isNew ? 'wg.addPeer' : 'wg.editPeer'))),
    div(
      { class: 'panel-b' },
      () =>
        errorMessage.val
          ? div({ class: 'alert', role: 'alert' }, icon('alert', 16), span(errorMessage.val))
          : null,
      div(
        { class: 'form-row' },
        label({ class: 'lbl', for: 'wg-peer-name' }, t('wg.peerName')),
        div(
          { class: 'ctl' },
          input({
            id: 'wg-peer-name',
            type: 'text',
            value: peer.description,
            placeholder: 'Phone',
            oninput: (/** @type {Event} */ event) => {
              if (event.target instanceof HTMLInputElement) {
                draft.val = { ...draft.val, description: event.target.value };
              }
            },
          }),
        ),
      ),
      div(
        { class: 'form-row' },
        label({ class: 'lbl', for: 'wg-allowed' }, t('wg.allowedIps')),
        div(
          { class: 'ctl' },
          input({
            id: 'wg-allowed',
            type: 'text',
            value: allowedDraft,
            placeholder: '10.8.0.2/32',
            oninput: (/** @type {Event} */ event) => {
              if (event.target instanceof HTMLInputElement) allowedDraft.val = event.target.value;
            },
          }),
          small({ class: 'form-hint' }, t('wg.allowedIpsHint')),
        ),
      ),
      div(
        { class: 'form-row' },
        label({ class: 'lbl', for: 'wg-public-key' }, t('wg.publicKey')),
        div(
          { class: 'ctl' },
          input({
            id: 'wg-public-key',
            type: 'text',
            class: 'mono',
            value: peer.publicKey,
            oninput: (/** @type {Event} */ event) => {
              if (event.target instanceof HTMLInputElement) {
                draft.val = { ...draft.val, publicKey: event.target.value };
              }
            },
          }),
          button(
            { class: 'btn small', type: 'button', onclick: generateKeys },
            icon('refresh', 14),
            t('wg.generateKeys'),
          ),
        ),
      ),
      div(
        { class: 'form-row' },
        label({ class: 'lbl', for: 'wg-private-key' }, t('wg.privateKey')),
        div(
          { class: 'ctl' },
          input({
            id: 'wg-private-key',
            type: 'password',
            class: 'mono',
            value: peer.privateKey,
            oninput: (/** @type {Event} */ event) => {
              if (event.target instanceof HTMLInputElement) {
                draft.val = { ...draft.val, privateKey: event.target.value };
              }
            },
          }),
          small({ class: 'form-hint' }, t('wg.privateKeyHint')),
        ),
      ),
      div(
        { class: 'form-row' },
        label({ class: 'lbl', for: 'wg-psk' }, t('wg.presharedKey')),
        div(
          { class: 'ctl' },
          input({
            id: 'wg-psk',
            type: 'text',
            class: 'mono',
            value: peer.presharedKey,
            oninput: (/** @type {Event} */ event) => {
              if (event.target instanceof HTMLInputElement) {
                draft.val = { ...draft.val, presharedKey: event.target.value };
              }
            },
          }),
          button(
            { class: 'btn small', type: 'button', onclick: generatePsk },
            icon('refresh', 14),
            t('wg.generatePsk'),
          ),
        ),
      ),
      div(
        { class: 'form-row' },
        label({ class: 'lbl', for: 'wg-endpoint' }, t('wg.endpoint')),
        div(
          { class: 'ctl' },
          input({
            id: 'wg-endpoint',
            type: 'text',
            value: peer.endpointHost,
            placeholder: t('wg.endpointOptional'),
            oninput: (/** @type {Event} */ event) => {
              if (event.target instanceof HTMLInputElement) {
                draft.val = { ...draft.val, endpointHost: event.target.value };
              }
            },
          }),
          input({
            type: 'text',
            inputmode: 'numeric',
            class: 'short-input',
            value: peer.endpointPort,
            placeholder: 'port',
            oninput: (/** @type {Event} */ event) => {
              if (event.target instanceof HTMLInputElement) {
                draft.val = { ...draft.val, endpointPort: event.target.value };
              }
            },
          }),
        ),
      ),
      div(
        { class: 'form-row' },
        label({ class: 'lbl', for: 'wg-keepalive' }, t('wg.keepalive')),
        div(
          { class: 'ctl' },
          input({
            id: 'wg-keepalive',
            type: 'text',
            inputmode: 'numeric',
            value: peer.keepalive,
            oninput: (/** @type {Event} */ event) => {
              if (event.target instanceof HTMLInputElement) {
                draft.val = { ...draft.val, keepalive: event.target.value };
              }
            },
          }),
        ),
      ),
      div(
        { class: 'form-row' },
        label({ class: 'lbl', for: 'wg-qr-endpoint' }, t('wg.qrEndpoint')),
        div(
          { class: 'ctl' },
          input({
            id: 'wg-qr-endpoint',
            type: 'text',
            value: qrEndpoint,
            oninput: (/** @type {Event} */ event) => {
              if (event.target instanceof HTMLInputElement) qrEndpoint.val = event.target.value;
            },
          }),
          small({ class: 'form-hint' }, t('wg.qrEndpointHint')),
        ),
      ),
      () => qrPreview(),
      div(
        { class: 'form-actions' },
        button({ class: 'btn', type: 'button', onclick: cancelEdit }, t('common.cancel')),
        button(
          {
            class: 'btn primary',
            type: 'submit',
            disabled: saving,
            onclick: save,
          },
          () => (saving.val ? t('common.saving') : t('wg.savePeer')),
        ),
      ),
    ),
  );
}

/** @returns {HTMLElement[]} */
function peerRows() {
  if (!wgPeers.val.length) {
    return [tr(td({ colspan: 5 }, p({ class: 'muted' }, t('wg.noPeers'))))];
  }

  return wgPeers.val.map((peer) => {
    const runtime = peerRuntime(peer);
    const online =
      Number(runtime?.latest_handshake ?? 0) > 0 &&
      Date.now() / 1000 - Number(runtime?.latest_handshake) < 180;

    return tr(
      td(b(peer.description || t('wg.untitled'))),
      td({ class: 'mono' }, peer.allowedIps.join(', ') || '—'),
      td({ class: 'mono' }, runtime?.endpoint ?? '—'),
      td(
        span(
          { class: `badge ${online ? 'ok' : 'off'}` },
          span({ class: 'dot' }),
          online ? t('wg.online') : t('wg.idle'),
        ),
      ),
      td(
        { class: 'actions-col' },
        div(
          { class: 'ab-row-actions' },
          button(
            { class: 'icon-btn', type: 'button', title: t('common.edit'), 'aria-label': t('common.edit'), onclick: () => startEdit(peer.key) },
            icon('edit', 15),
          ),
          confirmDelete.val === peer.key
            ? [
                button(
                  { class: 'btn small danger', type: 'button', onclick: () => removePeer(peer.key) },
                  t('wg.confirmDelete'),
                ),
                button(
                  { class: 'btn small', type: 'button', onclick: () => { confirmDelete.val = ''; } },
                  t('common.cancel'),
                ),
              ]
            : button(
                { class: 'icon-btn danger', type: 'button', title: t('common.delete'), 'aria-label': t('common.delete'), onclick: () => removePeer(peer.key) },
                icon('trash', 15),
              ),
        ),
      ),
    );
  });
}

/** @returns {HTMLElement} */
function pageContent() {
  if (!wgLoaded.val) {
    return section({ class: 'panel' }, div({ class: 'empty tall' }, div({ class: 'spinner' })));
  }

  const iface = wgInterface.val;

  if (!iface) return createInterfacePanel();

  return div(
    () =>
      errorMessage.val
        ? div({ class: 'alert', role: 'alert' }, icon('alert', 16), span(errorMessage.val))
        : null,
    () => peerEditor(),
    section(
      { class: 'panel' },
      div(
        { class: 'panel-h' },
        h2(
          { class: 'wg-title' },
          t('wg.instanceTitle', { name: iface.name.toUpperCase() }),
        ),
        span({ class: 'sub' }, `${t('wg.listenPort')}: ${iface.listenPort || '—'}`),
      ),
      div(
        { class: 'panel-b' },
        p({ class: 'mono wg-key' }, `${t('wg.publicKey')}: ${iface.publicKey || '—'}`),
        p({ class: 'mono muted' }, `${t('wg.allowedIps')}: ${iface.addresses.join(', ') || '—'}`),
      ),
    ),
    section(
      { class: 'panel' },
      div(
        { class: 'panel-h' },
        h2(t('wg.peers')),
        button(
          { class: 'btn small', type: 'button', onclick: startAdd },
          icon('plus', 14),
          t('wg.addPeer'),
        ),
      ),
      div(
        { class: 'table-wrap' },
        table(
          thead(
            tr(
              th(t('wg.peer')),
              th(t('wg.allowedIps')),
              th(t('wg.endpoint')),
              th(t('wg.state')),
              th({ class: 'actions-col' }),
            ),
          ),
          tbody(.../** @type {any} */ (peerRows())),
        ),
      ),
      () =>
        saved.val
          ? div({ class: 'service-saved' }, icon('check', 15), span(saved.val))
          : null,
    ),
  );
}

/** @returns {HTMLElement} */
export function wireguardPage() {
  void loadWireguard();

  if (!heartbeat) {
    heartbeat = true;
    document.addEventListener('mana:refresh', () => {
      if (route.val === '/wireguard' && !document.hidden && editingKey.val === null) {
        void loadWireguard(true);
      }
    });
  }

  return div(
    { 'data-page': 'wireguard' },
    serviceHeader({
      service: WG,
      title: () => t(WG.title),
      sub: () => t('service.wireguard.description'),
      running: () => Boolean(wgInterface.val?.up),
      statusLabel: () =>
        wgInterface.val?.up ? t('common.up') : t('common.down'),
      version: () => wgVersion.val,
      meta: () =>
        wgInterface.val
          ? `${wgInterface.val.name.toUpperCase()} · ${wgInterface.val.addresses.join(', ')}`
          : '',
      actions: [
        {
          label: t('common.start'),
          icon: 'play',
          disabled: () => actionBusy.val !== null || Boolean(wgInterface.val?.up),
          onclick: () => act('start'),
        },
        {
          label: t('common.stop'),
          icon: 'stop',
          disabled: () => actionBusy.val !== null || !wgInterface.val?.up,
          onclick: () => act('stop'),
        },
        {
          label: t('common.restart'),
          icon: 'refresh',
          disabled: () => actionBusy.val !== null,
          onclick: () => act('restart'),
        },
      ],
    }),
    () => pageContent(),
  );
}

/** @returns {HTMLElement} */
export function wireguardRoute() {
  return div(() =>
    packagesLoaded.val && !packagesError.val && !isInstalled(WG)
      ? servicePage(WG)
      : wireguardPage(),
  );
}
