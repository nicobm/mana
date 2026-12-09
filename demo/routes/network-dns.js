import van from '../vendor/van.js';
import { icon } from '../components/icons.js';
import { pageHeader } from '../components/service-page.js';
import { demoMode } from '../lib/demo.js';
import { registerDiagnostics } from '../lib/diagnostics.js';
import { dohInstances, dohSettings, dohStatus, loadDoh, refreshDohStatus } from '../lib/doh.js';
import { t } from '../lib/i18n.js';
import { call } from '../lib/rpc.js';
import { route } from '../lib/router.js';

const { div, section, span, p, h2, code, dl, dt, dd } = van.tags;

const forwards = van.state(/** @type {string[]} */ ([]));
const peerdns = van.state(true);
const lanAddress = van.state('');
const wanDns = van.state(/** @type {string[]} */ ([]));
const loading = van.state(false);
const error = van.state('');
const loaded = van.state(false);

let heartbeat = false;

/**
 * @param {any} iface
 * @returns {boolean}
 */
function isWan(iface) {
  return (
    iface.interface === 'wan' ||
    iface.interface === 'wan6' ||
    /^w(an|wan)/.test(iface.interface ?? '')
  );
}

/**
 * @param {unknown} value
 * @returns {string[]}
 */
function listValues(value) {
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  return value == null || value === '' ? [] : [String(value)];
}

/**
 * @param {string} value
 * @returns {{ address: string, port: string }}
 */
function parseForward(value) {
  let text = value.trim();

  // dnsmasq domain-specific servers look like /example.com/203.0.113.1#53.
  const domain = text.match(/^\/[^/]*\/(.+)$/);
  if (domain) text = domain[1];

  const hash = text.lastIndexOf('#');
  if (hash >= 0) {
    return { address: text.slice(0, hash), port: text.slice(hash + 1) };
  }

  return { address: text, port: '' };
}

/**
 * @param {string} value
 * @returns {string}
 */
function normalizeAddress(value) {
  return value.replace(/^\[|\]$/g, '').trim().toLowerCase();
}

/**
 * @param {string} forward
 * @param {import('../lib/doh.js').DohInstance} instance
 * @returns {boolean}
 */
function matchesDoh(forward, instance) {
  const parsed = parseForward(forward);
  const address = normalizeAddress(parsed.address);
  const instanceAddress = normalizeAddress(instance.listenAddr || '127.0.0.1');
  const port = parsed.port;
  const instancePort = instance.listenPort;

  const addressOk = !address || address === instanceAddress;
  const portOk = !port || !instancePort || port === instancePort;

  return addressOk && portOk && Boolean(port || instancePort);
}

/**
 * @returns {{ forward: string, instance: import('../lib/doh.js').DohInstance }[]}
 */
function dohMatches() {
  const matches = [];

  for (const forward of forwards.val) {
    for (const instance of dohInstances.val) {
      if (matchesDoh(forward, instance)) matches.push({ forward, instance });
    }
  }

  return matches;
}

/**
 * Loopback forwards with a port but no matching DoH instance. These are usually
 * stale entries left by a removed backup instance.
 *
 * @returns {string[]}
 */
function unmatchedDohForwards() {
  return forwards.val.filter((forward) => {
    const parsed = parseForward(forward);
    const address = normalizeAddress(parsed.address);
    const loopback =
      address === '127.0.0.1' || address === '::1' || address === 'localhost';

    if (!loopback || !parsed.port) return false;

    return !dohInstances.val.some((instance) => matchesDoh(forward, instance));
  });
}

/**
 * @returns {string[]}
 */
function instanceTargets() {
  return [
    ...new Set(
      dohInstances.val.map(
        (instance) =>
          `${instance.listenAddr || '127.0.0.1'}#${instance.listenPort || '?'}`,
      ),
    ),
  ];
}

/**
 * @returns {string[]}
 */
function dohTargets() {
  return [
    ...new Set(
      dohMatches().map(
        ({ instance }) => `${instance.listenAddr || '127.0.0.1'}#${instance.listenPort || '?'}`,
      ),
    ),
  ];
}

/** @returns {boolean} */
function forceDnsActive() {
  return Boolean(dohStatus.val?.force_dns_active);
}

/** @returns {string} */
function upstreamSummary() {
  const targets = dohTargets();
  if (targets.length) return targets.join(', ');
  if (forceDnsActive() && dohInstances.val.length) return instanceTargets().join(', ');
  if (forwards.val.length) return forwards.val.join(', ');
  if (peerdns.val) {
    return wanDns.val.length ? wanDns.val.join(', ') : t('dnsPage.ispDns');
  }
  return t('dnsPage.noUpstream');
}

/**
 * @returns {{ kind: 'ok' | 'forced' | 'stopped' | 'notUsed' | 'none', targets: string[] }}
 */
function dnsState() {
  const matches = dohMatches();
  const running = Boolean(dohStatus.val?.running);
  const forced = forceDnsActive();

  if (!running && (matches.length || forced)) {
    return {
      kind: 'stopped',
      targets: matches.length ? dohTargets() : instanceTargets(),
    };
  }

  if (matches.length) {
    return { kind: 'ok', targets: dohTargets() };
  }

  if (forced) {
    return { kind: 'forced', targets: instanceTargets() };
  }

  if (dohInstances.val.length) {
    return { kind: 'notUsed', targets: [] };
  }

  return { kind: 'none', targets: [] };
}

/**
 * @param {'ok' | 'forced' | 'stopped' | 'notUsed' | 'none'} kind
 * @returns {string}
 */
function stateTitle(kind) {
  if (kind === 'ok' || kind === 'forced') return t('dnsPage.status.ok');
  if (kind === 'stopped') return t('dnsPage.status.stopped');
  if (kind === 'notUsed') return t('dnsPage.status.notUsed');
  return t('dnsPage.status.none');
}

/**
 * @param {'ok' | 'forced' | 'stopped' | 'notUsed' | 'none'} kind
 * @param {string[]} targets
 * @returns {string}
 */
function stateDetail(kind, targets) {
  const upstream = upstreamSummary();

  if (kind === 'forced') {
    return t('dnsPage.status.forcedDetail', { targets: targets.join(', ') });
  }
  if (kind === 'ok') return t('dnsPage.status.okDetail', { targets: targets.join(', ') });
  if (kind === 'stopped') return t('dnsPage.status.stoppedDetail', { targets: targets.join(', ') });
  if (kind === 'notUsed') return t('dnsPage.status.notUsedDetail', { upstream });
  return t('dnsPage.status.noneDetail', { upstream });
}

/** @returns {Promise<void>} */
async function load() {
  if (loaded.val) return;
  loaded.val = true;

  loading.val = true;
  error.val = '';

  try {
    if (demoMode) {
      const [dump] = await Promise.all([
        call('network.interface', 'dump'),
        loadDoh(),
      ]);
      const list = dump?.interface ?? [];
      const lan = list.find((/** @type {any} */ item) => item.interface === 'lan');
      const wan = list.find(isWan);

      lanAddress.val = lan?.['ipv4-address']?.[0]?.address ?? '';
      wanDns.val = Array.isArray(wan?.['dns-server']) ? wan['dns-server'] : [];
      peerdns.val = Math.random() > 0.25;

      const instances = dohInstances.val;
      if (instances.length && Math.random() > 0.2) {
        const count = 1 + Math.floor(Math.random() * instances.length);
        forwards.val = instances.slice(0, count).map(
          (instance) => `${instance.listenAddr || '127.0.0.1'}#${instance.listenPort}`,
        );
      } else if (Math.random() > 0.5) {
        forwards.val = [`203.0.113.${2 + Math.floor(Math.random() * 250)}`];
      } else {
        forwards.val = [];
      }
      return;
    }

    const [dhcp, network, dump] = await Promise.all([
      call('uci', 'get', { config: 'dhcp' }),
      call('uci', 'get', { config: 'network' }),
      call('network.interface', 'dump'),
    ]);

    const values = dhcp?.values ?? {};
    const dnsmasqEntries = Object.entries(values).filter(
      ([key]) => key === 'dnsmasq' || key.startsWith('@dnsmasq'),
    );
    const servers = new Set();

    for (const [, value] of dnsmasqEntries) {
      const entry = /** @type {Record<string, any>} */ (value);

      for (const key of ['server', 'doh_server', 'doh_backup_server']) {
        for (const item of listValues(entry?.[key])) servers.add(item);
      }
    }

    forwards.val = [...servers];

    const wan = network?.values?.wan ?? {};
    peerdns.val = wan.peerdns == null ? true : wan.peerdns === '1' || wan.peerdns === true;

    const list = dump?.interface ?? [];
    const lan = list.find((/** @type {any} */ item) => item.interface === 'lan');
    const wanStatus = list.find(isWan);

    lanAddress.val = lan?.['ipv4-address']?.[0]?.address ?? '';
    wanDns.val = Array.isArray(wanStatus?.['dns-server']) ? wanStatus['dns-server'] : [];

    await loadDoh();
  } catch (err) {
    error.val = err instanceof Error ? err.message : String(err);
  } finally {
    loading.val = false;
  }
}

/** @returns {void} */
function subscribeHeartbeat() {
  if (heartbeat) return;
  heartbeat = true;

  document.addEventListener('mana:refresh', () => {
    if (route.val === '/network/dns' && !document.hidden) void refreshDohStatus();
  });
}

/**
 * @param {string} label
 * @param {string} value
 * @param {string} [state]
 * @returns {HTMLElement}
 */
function step(label, value, state = '') {
  return div(
    { class: `dns-step ${state}` },
    span({ class: 'dns-step-k' }, label),
    span({ class: 'dns-step-v mono' }, value),
  );
}

/** @returns {HTMLElement} */
function statusBanner() {
  const state = dnsState();
  const iconName =
    state.kind === 'ok' || state.kind === 'forced'
      ? 'check'
      : state.kind === 'none'
        ? 'globe'
        : 'alert';

  return section(
    { class: `dns-status ${state.kind}` },
    div({ class: 'dns-status-icon' }, icon(/** @type {any} */ (iconName), 20)),
    div(
      { class: 'dns-status-body' },
      h2(stateTitle(state.kind)),
      p(stateDetail(state.kind, state.targets)),
    ),
  );
}

/** @returns {HTMLElement} */
function chainPanel() {
  const state = dnsState();
  const usingDoh = state.kind === 'ok' || state.kind === 'forced';
  const upstreamLabel =
    state.kind === 'forced'
      ? t('dnsPage.dohForce')
      : usingDoh
        ? t('dnsPage.doh')
        : peerdns.val
          ? t('dnsPage.ispDns')
          : t('dnsPage.noUpstream');
  const upstreamValue = usingDoh
    ? state.targets.join(', ')
    : peerdns.val
      ? wanDns.val.join(', ') || '—'
      : '—';
  const upstreamState =
    state.kind === 'ok' || state.kind === 'forced'
      ? 'active'
      : state.kind === 'stopped' || state.kind === 'notUsed'
        ? 'warn'
        : peerdns.val
          ? 'neutral'
          : 'warn';

  return section(
    { class: 'panel' },
    div(
      { class: 'panel-h' },
      h2(t('dnsPage.chain')),
      span({ class: 'sub' }, t('dnsPage.chainHint')),
    ),
    div(
      { class: 'panel-b' },
      div(
        { class: 'dns-chain' },
        step(t('dnsPage.chainDevices'), t('dnsPage.chainLan'), 'active'),
        span({ class: 'dns-arrow' }, '→'),
        step(
          t('dnsPage.chainRouter'),
          lanAddress.val ? `${lanAddress.val}#53` : '—',
          lanAddress.val ? 'active' : 'warn',
        ),
        span({ class: 'dns-arrow' }, '→'),
        step(upstreamLabel, upstreamValue, upstreamState),
        span({ class: 'dns-arrow' }, '→'),
        step(
          t('dnsPage.chainInternet'),
          t('dnsPage.chainInternetValue'),
          upstreamState === 'active' ? 'active' : 'neutral',
        ),
      ),
    ),
  );
}

/** @returns {HTMLElement} */
function summaryPanel() {
  const state = dnsState();
  const configured = dohInstances.val.length > 0;
  const running = Boolean(dohStatus.val?.running);

  return section(
    { class: 'panel' },
    div({ class: 'panel-h' }, h2(t('dnsPage.summary'))),
    div(
      { class: 'panel-b' },
      dl(
        { class: 'kv' },
        dt(t('dnsPage.devices')),
        dd({ class: 'mono' }, () => (lanAddress.val ? `${lanAddress.val}#53` : '—')),
        dt(t('dnsPage.upstream')),
        dd({ class: 'mono' }, upstreamSummary),
        dt(t('dnsPage.doh')),
        dd(() => {
          if (!configured) return t('dnsPage.notConfigured');
          const label = running ? t('common.active') : t('common.inactive');
          const count =
            dohInstances.val.length === 1
              ? t('dnsPage.oneInstance')
              : t('dnsPage.instances', { count: dohInstances.val.length });
          return `${label} · ${count}`;
        }),
        dt(t('dnsPage.forceDns')),
        dd(() => (dohStatus.val?.force_dns_active ? t('common.yes') : t('common.no'))),
        dt(t('dnsPage.ispDns')),
        dd({ class: 'mono' }, () => (wanDns.val.length ? wanDns.val.join(', ') : '—')),
      ),
      p({ class: 'service-note' }, t('dnsPage.browserNote')),
      p({ class: 'service-note' }, t('dnsPage.verifyHint')),
      state.kind === 'ok' || state.kind === 'forced'
        ? null
        : p({ class: 'service-note' }, t('dnsPage.checkHint')),
    ),
  );
}

/** @returns {HTMLElement} */
function forwardsPanel() {
  return section(
    { class: 'panel' },
    div({ class: 'panel-h' }, h2(t('dnsPage.forwards'))),
    div(
      { class: 'panel-b' },
      () =>
        forwards.val.length
          ? div(
              { class: 'domain-list' },
              forwards.val.map((entry) => code({ class: 'domain-chip' }, entry)),
            )
          : p(
              { class: 'muted' },
              forceDnsActive() ? t('dnsPage.emptyForceDns') : t('dnsPage.empty'),
            ),
      dl(
        { class: 'kv' },
        dt(t('dnsPage.peerdns')),
        dd(
          span(
            { class: `badge ${peerdns.val ? 'neutral' : 'ok'}` },
            span({ class: 'dot' }),
            peerdns.val ? t('common.yes') : t('common.no'),
          ),
        ),
      ),
      p({ class: 'service-note' }, t('dnsPage.peerdnsHelp')),
      () => {
        const unmatched = unmatchedDohForwards();
        return unmatched.length
          ? p(
              { class: 'service-note warn-note' },
              t('dnsPage.unmatchedForwards', { targets: unmatched.join(', ') }),
            )
          : null;
      },
    ),
  );
}

/** @returns {HTMLElement} */
export function dnsPage() {
  subscribeHeartbeat();
  void load();

  return div(
    { 'data-page': 'dns' },
    pageHeader({
      breadcrumb: t('nav.network'),
      title: () => t('dnsPage.title'),
      sub: () => t('dnsPage.subtitle'),
    }),
    () =>
      loading.val
        ? section({ class: 'panel' }, div({ class: 'empty tall' }, div({ class: 'spinner' })))
        : div(
            () =>
              error.val
                ? div({ class: 'alert', role: 'alert' }, icon('alert', 16), span(error.val))
                : null,
            statusBanner(),
            chainPanel(),
            summaryPanel(),
            forwardsPanel(),
          ),
  );
}

registerDiagnostics(
  '/network/dns',
  () => ({
    error: error.val,
    forwards: forwards.val,
    peerdns: peerdns.val,
    lan_address: lanAddress.val,
    wan_dns: wanDns.val,
    doh_instances: dohInstances.val,
    doh_settings: dohSettings.val,
    doh_status: dohStatus.val,
    detected: dnsState(),
    unmatched_forwards: unmatchedDohForwards(),
  }),
  () => {
    const kind = dnsState().kind;
    return (
      Boolean(error.val) ||
      kind === 'stopped' ||
      kind === 'notUsed' ||
      unmatchedDohForwards().length > 0
    );
  },
);
