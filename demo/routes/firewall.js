import van from '../vendor/van.js';
import { icon } from '../components/icons.js';
import { pageHeader } from '../components/service-page.js';
import { demoMode } from '../lib/demo.js';
import { registerDiagnostics } from '../lib/diagnostics.js';
import { t } from '../lib/i18n.js';
import { call } from '../lib/rpc.js';

const {
  div,
  section,
  span,
  p,
  h2,
  b,
  table,
  thead,
  tbody,
  tr,
  th,
  td,
  dl,
  dt,
  dd,
} = van.tags;

const DEMO_ZONES = [
  { name: 'lan', input: 'ACCEPT', output: 'ACCEPT', forward: 'ACCEPT', masq: false, networks: 'lan', mtu: false, forwardTo: 'wan' },
  { name: 'wan', input: 'REJECT', output: 'ACCEPT', forward: 'REJECT', masq: true, networks: 'wan wan6', mtu: true, forwardTo: '' },
  { name: 'vpn', input: 'DROP', output: 'ACCEPT', forward: 'REJECT', masq: false, networks: 'wg0', mtu: false, forwardTo: 'wan' },
];

const DEMO_RULES = [
  { name: 'Allow-DHCP-Renew', src: 'wan', dest: '', proto: 'udp', dest_port: '68', target: 'ACCEPT', enabled: true },
  { name: 'Allow-Ping', src: 'wan', dest: '', proto: 'icmp', dest_port: '', target: 'ACCEPT', enabled: true },
  { name: 'Allow-DHCPv6', src: 'wan', dest: '', proto: 'udp', dest_port: '546', target: 'ACCEPT', enabled: true },
  { name: 'Allow-ICMPv6-Input', src: 'wan', dest: '', proto: 'icmp', dest_port: '', target: 'ACCEPT', enabled: true },
  { name: 'Allow-IPSec-ESP', src: 'wan', dest: '', proto: 'esp', dest_port: '', target: 'ACCEPT', enabled: true },
  { name: 'Allow-ISAKMP', src: 'wan', dest: '', proto: 'udp', dest_port: '500', target: 'ACCEPT', enabled: true },
  { name: 'Support-UDP-Traceroute', src: 'wan', dest: '', proto: 'udp', dest_port: '33434:33689', target: 'REJECT', enabled: false },
];

const zones = van.state([...DEMO_ZONES]);
const rules = van.state([...DEMO_RULES]);
const offloading = van.state('none');
const loading = van.state(false);
const loaded = van.state(false);
const error = van.state('');

/** @param {string} value @returns {string} */
function zoneLabel(value) {
  if (value === '' || value == null) return t('fw.thisDevice');
  if (value === '*') return t('fw.anyZone');
  return value;
}

/** @returns {Promise<void>} */
async function load() {
  if (loaded.val) return;
  loaded.val = true;

  if (demoMode) return;

  loading.val = true;
  error.val = '';

  try {
    const reply = await call('uci', 'get', { config: 'firewall' });
    const values = reply?.values ?? {};
    const entries = Object.entries(values);

    const defaults = entries.find(
      ([key, value]) =>
        key === 'defaults' ||
        key.startsWith('@defaults') ||
        (value &&
          typeof value === 'object' &&
          ('flow_offloading' in value || 'flow_offloading_hw' in value)),
    );
    if (defaults) {
      const value = /** @type {any} */ (defaults[1]);
      const hardware =
        value.flow_offloading_hw === '1' ||
        value.flow_offloading_hw === true ||
        value.flow_offloading_hw === 'true';
      const software =
        value.flow_offloading === '1' ||
        value.flow_offloading === true ||
        value.flow_offloading === 'true';

      offloading.val = hardware ? 'hardware' : software ? 'software' : 'none';
    }

    zones.val = entries
      .filter(([key, value]) => key.startsWith('@zone') || (value && value.name && value.input))
      .map(([, value]) => {
        const zone = /** @type {any} */ (value);
        return {
          name: zone.name ?? '—',
          input: zone.input ?? '—',
          output: zone.output ?? '—',
          forward: zone.forward ?? '—',
          masq: zone.masq === '1' || zone.masq === true,
          networks: Array.isArray(zone.network) ? zone.network.join(' ') : zone.network ?? '—',
          mtu: zone.mtu_fix === '1' || zone.mtu_fix === true,
          forwardTo: '',
        };
      });

    rules.val = entries
      .filter(([key, value]) => key.startsWith('@rule') || (value && value.target && value.name))
      .map(([, value]) => {
        const rule = /** @type {any} */ (value);
        return {
          name: rule.name ?? '—',
          src: rule.src ?? '',
          dest: rule.dest ?? '',
          proto: Array.isArray(rule.proto) ? rule.proto.join(' ') : rule.proto ?? '—',
          dest_port: rule.dest_port ?? '',
          target: rule.target ?? '—',
          enabled: rule.enabled !== '0' && rule.enabled !== false,
        };
      });
  } catch (err) {
    error.val = t('fw.readOnlyError', {
      error: err instanceof Error ? err.message : String(err),
    });
  } finally {
    loading.val = false;
  }
}

/** @param {string} value @returns {string} */
function offloadingLabel(value) {
  if (value === 'hardware') return t('fw.hardware');
  if (value === 'software') return t('fw.software');
  return t('fw.none');
}

/** @returns {HTMLElement} */
function pageContent() {
  return div(
    () =>
      loading.val
        ? section({ class: 'panel' }, div({ class: 'empty tall' }, div({ class: 'spinner' })))
        : null,
    () =>
      error.val
        ? div({ class: 'alert', role: 'alert' }, icon('alert', 16), span(error.val))
        : null,
    section(
      { class: 'panel' },
      div({ class: 'panel-h' }, h2(t('fw.offloading'))),
      div(
        { class: 'panel-b' },
        dl(
          { class: 'kv' },
          dt(t('fw.type')),
          dd(
            span(
              { class: `badge ${offloading.val === 'none' ? 'neutral' : 'ok'}` },
              span({ class: 'dot' }),
              () => offloadingLabel(offloading.val),
            ),
          ),
        ),
      ),
    ),
    section(
      { class: 'panel' },
      div(
        { class: 'panel-h' },
        h2(t('fw.zones')),
        span({ class: 'sub' }, () => String(zones.val.length)),
      ),
      div(
        { class: 'table-wrap' },
        table(
          thead(
            tr(
              th(t('fw.zone')),
              th(t('fw.forwardTo')),
              th(t('fw.input')),
              th(t('fw.output')),
              th(t('fw.forward')),
              th(t('fw.masq')),
              th(t('fw.mtuFix')),
              th(t('fw.networks')),
            ),
          ),
          tbody(
            zones.val.length
              ? zones.val.map((zone) =>
                  tr(
                    td(b(zone.name)),
                    td(zone.forwardTo ? `→ ${zone.forwardTo}` : '—'),
                    td({ class: 'mono' }, zone.input),
                    td({ class: 'mono' }, zone.output),
                    td({ class: 'mono' }, zone.forward),
                    td(zone.masq ? t('common.yes') : t('common.no')),
                    td(zone.mtu ? t('common.yes') : t('common.no')),
                    td({ class: 'mono' }, zone.networks),
                  ),
                )
              : tr(td({ colspan: 8 }, t('fw.noZones'))),
          ),
        ),
      ),
    ),
    section(
      { class: 'panel' },
      div(
        { class: 'panel-h' },
        h2(t('fw.rules')),
        span({ class: 'sub' }, () => String(rules.val.length)),
      ),
      div(
        { class: 'table-wrap' },
        table(
          thead(
            tr(
              th(t('fw.rule')),
              th(t('fw.source')),
              th(t('fw.destination')),
              th(t('fw.protocol')),
              th(t('fw.port')),
              th(t('fw.target')),
              th(t('fw.enabled')),
            ),
          ),
          tbody(
            rules.val.length
              ? rules.val.map((rule) =>
                  tr(
                    td(b(rule.name)),
                    td(zoneLabel(rule.src)),
                    td(zoneLabel(rule.dest)),
                    td({ class: 'mono' }, rule.proto),
                    td({ class: 'mono' }, rule.dest_port || '—'),
                    td({ class: 'mono' }, rule.target),
                    td(
                      span(
                        { class: `badge ${rule.enabled ? 'ok' : 'off'}` },
                        span({ class: 'dot' }),
                        rule.enabled ? t('common.active') : t('common.inactive'),
                      ),
                    ),
                  ),
                )
              : tr(td({ colspan: 7 }, t('fw.noRules'))),
          ),
        ),
      ),
    ),
  );
}

/** @returns {HTMLElement} */
export function firewallPage() {
  void load();

  return div(
    { 'data-page': 'firewall' },
    pageHeader({
      breadcrumb: t('nav.network'),
      title: () => t('fw.title'),
      sub: () => t('fw.subtitle'),
    }),
    () => pageContent(),
  );
}

registerDiagnostics(
  '/network/firewall',
  () => ({
    error: error.val,
    offloading: offloading.val,
    zones: zones.val,
    rules: rules.val,
  }),
  () => Boolean(error.val),
);
