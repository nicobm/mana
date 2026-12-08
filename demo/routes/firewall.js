import van from '../vendor/van.js';
import { icon } from '../components/icons.js';
import { markDemoChange, refreshChanges } from '../lib/changes.js';
import { demoMode } from '../lib/demo.js';
import { t } from '../lib/i18n.js';
import { call } from '../lib/rpc.js';

const {
  div,
  section,
  span,
  p,
  h2,
  b,
  small,
  table,
  thead,
  tbody,
  tr,
  th,
  td,
  select,
  option,
  input,
  label,
  button,
  form,
} = van.tags;

const DEMO_ZONES = [
  { key: '@zone[0]', name: 'lan', input: 'ACCEPT', output: 'ACCEPT', forward: 'ACCEPT', masq: false, networks: 'lan', mtu: false, forwardTo: 'wan' },
  { key: '@zone[1]', name: 'wan', input: 'REJECT', output: 'ACCEPT', forward: 'REJECT', masq: true, networks: 'wan wan6', mtu: true, forwardTo: '' },
];

const DEMO_RULES = [
  { key: '@rule[0]', name: 'Allow-DHCP-Renew', src: 'wan', dest: '', proto: 'udp', dest_port: '68', target: 'ACCEPT', enabled: true },
  { key: '@rule[1]', name: 'Allow-Ping', src: 'wan', dest: '', proto: 'icmp', dest_port: '', target: 'ACCEPT', enabled: true },
  { key: '@rule[2]', name: 'Allow-IGMP', src: 'wan', dest: '', proto: 'igmp', dest_port: '', target: 'ACCEPT', enabled: true },
  { key: '@rule[3]', name: 'Allow-DHCPv6', src: 'wan', dest: '', proto: 'udp', dest_port: '546', target: 'ACCEPT', enabled: true },
  { key: '@rule[4]', name: 'Allow-MLD', src: 'wan', dest: '', proto: 'icmp', dest_port: '', target: 'ACCEPT', enabled: true },
  { key: '@rule[5]', name: 'Allow-ICMPv6-Input', src: 'wan', dest: '', proto: 'icmp', dest_port: '', target: 'ACCEPT', enabled: true },
  { key: '@rule[6]', name: 'Allow-ICMPv6-Forward', src: 'wan', dest: '', proto: 'icmp', dest_port: '', target: 'ACCEPT', enabled: true },
  { key: '@rule[7]', name: 'Allow-IPSec-ESP', src: 'wan', dest: '', proto: 'esp', dest_port: '', target: 'ACCEPT', enabled: true },
  { key: '@rule[8]', name: 'Allow-ISAKMP', src: 'wan', dest: '', proto: 'udp', dest_port: '500', target: 'ACCEPT', enabled: true },
  { key: '@rule[9]', name: 'Support-UDP-Traceroute', src: 'wan', dest: '', proto: 'udp', dest_port: '33434:33689', target: 'REJECT', enabled: false },
];

const DEMO_FORWARDS = [
  { key: '@forwarding[0]', src: 'lan', dest: 'wan' },
];

const zones = van.state([...DEMO_ZONES]);
const rules = van.state([...DEMO_RULES]);
const forwards = van.state([...DEMO_FORWARDS]);
const offloading = van.state('none');
const defaultsKey = van.state('@defaults[0]');
const loading = van.state(false);
const saving = van.state(false);
const error = van.state('');
const staged = van.state('');
const addingZone = van.state(false);
const zoneName = van.state('');
const zoneInput = van.state('DROP');
const zoneOutput = van.state('ACCEPT');
const zoneForward = van.state('REJECT');
const zoneMasq = van.state(false);
const zoneMtu = van.state(false);
const zoneForwardTo = van.state('');
const zoneNetworks = van.state('');
const zoneError = van.state('');
const editingZoneKey = van.state('');
const confirmZoneDelete = van.state('');
const addingRule = van.state(false);
const ruleName = van.state('');
const ruleSrc = van.state('wan');
const ruleDest = van.state('');
const ruleProto = van.state('tcp udp');
const rulePort = van.state('');
const ruleTarget = van.state('ACCEPT');
const ruleError = van.state('');
/** @type {Set<string>} */
const deletedZones = new Set();
/** @type {Set<string>} */
const deletedForwardings = new Set();

/** @type {Map<string, boolean>} */
const stagedRules = new Map();
/** @type {Map<string, string>} */
const stagedZones = new Map();
let stagedOffloading = 'none';

let loaded = false;

/**
 * @param {any} zone
 * @returns {string}
 */
function zoneSignature(zone) {
  return [
    zone.input,
    zone.output,
    zone.forward,
    zone.masq,
    zone.networks,
    zone.mtu,
    zone.forwardTo,
  ].join('|');
}

/** @returns {void} */
function captureStaged() {
  stagedRules.clear();
  for (const rule of rules.val) stagedRules.set(rule.key, rule.enabled);
  stagedZones.clear();
  for (const zone of zones.val) stagedZones.set(zone.key, zoneSignature(zone));
  stagedOffloading = offloading.val;
}

/** @returns {Promise<void>} */
async function load() {
  if (loaded) return;
  loaded = true;

  if (demoMode) {
    captureStaged();
    return;
  }

  loading.val = true;
  error.val = '';

  try {
    const reply = await call('uci', 'get', { config: 'firewall' });
    const values = reply?.values ?? {};
    const entries = Object.entries(values);

    const defaults = entries.find(([key]) => key.startsWith('@defaults'));
    if (defaults) {
      defaultsKey.val = defaults[0];
      const value = /** @type {any} */ (defaults[1]);
      offloading.val =
        value.flow_offloading_hw === '1' || value.flow_offloading_hw === true
          ? 'hardware'
          : value.flow_offloading === '1' || value.flow_offloading === true
            ? 'software'
            : 'none';
    }

    zones.val = entries
      .filter(([key, value]) => key.startsWith('@zone') || (value && value.name && value.input))
      .map(([key, value]) => {
        const zone = /** @type {any} */ (value);
        return {
          key,
          name: zone.name ?? key,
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
      .map(([key, value]) => {
        const rule = /** @type {any} */ (value);
        return {
          key,
          name: rule.name ?? key,
          src: rule.src ?? '',
          dest: rule.dest ?? '',
          proto: Array.isArray(rule.proto) ? rule.proto.join(' ') : rule.proto ?? '—',
          dest_port: rule.dest_port ?? '',
          target: rule.target ?? '—',
          enabled: rule.enabled !== '0' && rule.enabled !== false,
        };
      });

    forwards.val = entries
      .filter(([key, value]) => key.startsWith('@forwarding') || (value && value.src && value.dest))
      .map(([key, value]) => {
        const forwarding = /** @type {any} */ (value);
        return {
          key,
          src: forwarding.src ?? '',
          dest: forwarding.dest ?? '',
        };
      });

    zones.val = zones.val.map((zone) => ({
      ...zone,
      forwardTo: forwards.val.find((forward) => forward.src === zone.name)?.dest ?? '',
    }));

    captureStaged();
  } catch (err) {
    error.val = t('fw.readOnlyError', {
      error: err instanceof Error ? err.message : String(err),
    });
  } finally {
    loading.val = false;
  }
}

/**
 * @param {number} index
 * @param {boolean} enabled
 * @returns {void}
 */
function toggleRule(index, enabled) {
  rules.val = rules.val.map((rule, position) =>
    position === index ? { ...rule, enabled } : rule,
  );
}

/**
 * @param {string} value
 * @returns {string}
 */
function zoneLabel(value) {
  if (value === '' || value == null) return t('fw.thisDevice');
  if (value === '*') return t('fw.anyZone');
  return value;
}

/** @returns {{ value: string, label: string }[]} */
function zoneChoices() {
  return [
    { value: '', label: t('fw.thisDevice') },
    { value: '*', label: t('fw.anyZone') },
    ...zones.val.map((zone) => ({ value: zone.name, label: zone.name })),
  ];
}

/** @returns {void} */
function openAddRule() {
  addingRule.val = true;
  ruleName.val = '';
  ruleSrc.val = zones.val.some((zone) => zone.name === 'wan')
    ? 'wan'
    : zones.val[0]?.name ?? '*';
  ruleDest.val = '';
  ruleProto.val = 'tcp udp';
  rulePort.val = '';
  ruleTarget.val = 'ACCEPT';
  ruleError.val = '';
}

/**
 * @param {Event} event
 * @returns {void}
 */
function addRule(event) {
  event.preventDefault();

  const name = ruleName.val.trim();
  const port = rulePort.val.trim();

  if (!name) {
    ruleError.val = t('fw.ruleNameRequired');
    return;
  }

  if (rules.val.some((rule) => rule.name.toLowerCase() === name.toLowerCase())) {
    ruleError.val = t('fw.ruleNameDuplicate');
    return;
  }

  if (port && !/^[0-9]+([:,-][0-9]+)*$/.test(port)) {
    ruleError.val = t('fw.portInvalid');
    return;
  }

  rules.val = [
    ...rules.val,
    {
      key: `new:${name}`,
      name,
      src: ruleSrc.val,
      dest: ruleDest.val,
      proto: ruleProto.val,
      dest_port: port,
      target: ruleTarget.val,
      enabled: true,
    },
  ];

  ruleError.val = '';
  addingRule.val = false;
  staged.val = '';
}

/**
 * @param {Event} event
 * @returns {void}
 */
function addZone(event) {
  event.preventDefault();
  const name = zoneName.val.trim().toLowerCase();
  const editing = editingZoneKey.val;

  if (!/^[a-z0-9_]+$/.test(name)) {
    zoneError.val = t('fw.zoneNameInvalid');
    return;
  }

  if (zones.val.some((zone) => zone.name === name && zone.key !== editing)) {
    zoneError.val = t('fw.zoneNameDuplicate');
    return;
  }

  const next = {
    name,
    input: zoneInput.val,
    output: zoneOutput.val,
    forward: zoneForward.val,
    masq: zoneMasq.val,
    mtu: zoneMtu.val,
    forwardTo: zoneForwardTo.val,
    networks: zoneNetworks.val.trim(),
  };

  zones.val =
    editing === 'new'
      ? [...zones.val, { key: `new:${name}`, ...next }]
      : zones.val.map((zone) => (zone.key === editing ? { ...zone, ...next } : zone));

  zoneError.val = '';
  addingZone.val = false;
  editingZoneKey.val = '';
  zoneName.val = '';
  zoneNetworks.val = '';
  zoneMasq.val = false;
  zoneMtu.val = false;
  zoneForwardTo.val = '';
  staged.val = '';
}

/**
 * @param {any} zone
 * @returns {void}
 */
function openAddZone() {
  addingZone.val = true;
  editingZoneKey.val = 'new';
  zoneName.val = '';
  zoneInput.val = 'DROP';
  zoneOutput.val = 'ACCEPT';
  zoneForward.val = 'REJECT';
  zoneMasq.val = false;
  zoneMtu.val = false;
  zoneForwardTo.val = '';
  zoneNetworks.val = '';
  zoneError.val = '';
}

/**
 * @param {any} zone
 * @returns {void}
 */
function editZone(zone) {
  addingZone.val = true;
  editingZoneKey.val = zone.key;
  zoneName.val = zone.name;
  zoneInput.val = zone.input;
  zoneOutput.val = zone.output;
  zoneForward.val = zone.forward;
  zoneMasq.val = zone.masq;
  zoneMtu.val = zone.mtu;
  zoneForwardTo.val = zone.forwardTo ?? '';
  zoneNetworks.val = zone.networks === '—' ? '' : zone.networks;
  zoneError.val = '';
}

/**
 * @param {any} zone
 * @returns {void}
 */
function removeZone(zone) {
  zones.val = zones.val.filter((item) => item.key !== zone.key);

  for (const forward of forwards.val.filter((item) => item.src === zone.name)) {
    if (!forward.key.startsWith('new:')) deletedForwardings.add(forward.key);
  }
  forwards.val = forwards.val.filter((item) => item.src !== zone.name);

  if (!zone.key.startsWith('new:')) deletedZones.add(zone.key);
  confirmZoneDelete.val = '';
  staged.val = '';
}

/** @returns {Promise<void>} */
async function save() {
  if (saving.val) return;

  saving.val = true;
  error.val = '';
  staged.val = '';

  try {
    const newRules = rules.val.filter((rule) => rule.key.startsWith('new:'));
    const changedRules = rules.val.filter(
      (rule) => !rule.key.startsWith('new:') && stagedRules.get(rule.key) !== rule.enabled,
    );
    const changedZones = zones.val.filter(
      (zone) => !zone.key.startsWith('new:') && stagedZones.get(zone.key) !== zoneSignature(zone),
    );
    const newZones = zones.val.filter((zone) => zone.key.startsWith('new:'));
    const offloadingChanged = offloading.val !== stagedOffloading;

    if (
      !changedRules.length &&
      !newRules.length &&
      !changedZones.length &&
      !newZones.length &&
      !deletedZones.size &&
      !deletedForwardings.size &&
      !offloadingChanged
    ) {
      staged.val = t('fw.noChanges');
      return;
    }

    if (demoMode) {
      const lines = [];

      for (const zone of changedZones) {
        lines.push(
          `uci set firewall.${zone.key}.input='${zone.input}'`,
          `uci set firewall.${zone.key}.output='${zone.output}'`,
          `uci set firewall.${zone.key}.forward='${zone.forward}'`,
          `uci set firewall.${zone.key}.masq='${zone.masq ? '1' : '0'}'`,
          `uci set firewall.${zone.key}.mtu_fix='${zone.mtu ? '1' : '0'}'`,
        );
      }

      for (const key of deletedZones) {
        lines.push(`uci del firewall.${key}`);
      }

      for (const key of deletedForwardings) {
        lines.push(`uci del firewall.${key}`);
      }

      for (const zone of newZones) {
        lines.push(
          `uci add firewall zone # =${zone.name}`,
          `uci set firewall.@zone[-1].name='${zone.name}'`,
          `uci set firewall.@zone[-1].input='${zone.input}'`,
          `uci set firewall.@zone[-1].output='${zone.output}'`,
          `uci set firewall.@zone[-1].forward='${zone.forward}'`,
          `uci set firewall.@zone[-1].masq='${zone.masq ? '1' : '0'}'`,
          `uci set firewall.@zone[-1].mtu_fix='${zone.mtu ? '1' : '0'}'`,
        );
      }

      for (const zone of [...changedZones, ...newZones]) {
        if (zone.forwardTo) {
          lines.push(
            `uci add firewall forwarding # =${zone.name}→${zone.forwardTo}`,
            `uci set firewall.@forwarding[-1].src='${zone.name}'`,
            `uci set firewall.@forwarding[-1].dest='${zone.forwardTo}'`,
          );
        }
      }

      for (const rule of changedRules) {
        lines.push(`uci set firewall.${rule.key}.enabled='${rule.enabled ? '1' : '0'}'`);
      }

      for (const rule of newRules) {
        lines.push(
          `uci add firewall rule # =${rule.name}`,
          `uci set firewall.@rule[-1].name='${rule.name}'`,
          `uci set firewall.@rule[-1].src='${rule.src}'`,
          `uci set firewall.@rule[-1].target='${rule.target}'`,
        );
        if (rule.dest) lines.push(`uci set firewall.@rule[-1].dest='${rule.dest}'`);
        if (rule.dest_port) lines.push(`uci set firewall.@rule[-1].dest_port='${rule.dest_port}'`);
      }

      if (offloadingChanged) {
        lines.push(
          `uci set firewall.${defaultsKey.val}.flow_offloading='${offloading.val !== 'none' ? '1' : '0'}'`,
          `uci set firewall.${defaultsKey.val}.flow_offloading_hw='${offloading.val === 'hardware' ? '1' : '0'}'`,
        );
      }

      markDemoChange('firewall', lines);
      deletedZones.clear();
      deletedForwardings.clear();
    } else {
      for (const key of deletedForwardings) {
        await call('uci', 'delete', { config: 'firewall', section: key });
      }
      deletedForwardings.clear();

      for (const zone of changedZones) {
        await call('uci', 'set', {
          config: 'firewall',
          section: zone.key,
          values: {
            input: zone.input,
            output: zone.output,
            forward: zone.forward,
            masq: zone.masq ? '1' : '0',
            mtu_fix: zone.mtu ? '1' : '0',
            network: zone.networks.split(/[,\s]+/).filter(Boolean),
          },
        });

        const previous = forwards.val.find((forward) => forward.src === zone.name)?.dest ?? '';

        if (previous !== zone.forwardTo) {
          for (const forward of forwards.val.filter((item) => item.src === zone.name)) {
            await call('uci', 'delete', { config: 'firewall', section: forward.key });
          }

          if (zone.forwardTo) {
            await call('uci', 'add', {
              config: 'firewall',
              type: 'forwarding',
              values: { src: zone.name, dest: zone.forwardTo },
            });
          }
        }
      }

      for (const key of deletedZones) {
        await call('uci', 'delete', { config: 'firewall', section: key });
      }
      deletedZones.clear();

      for (const zone of newZones) {
        await call('uci', 'add', {
          config: 'firewall',
          type: 'zone',
          name: zone.name,
          values: {
            name: zone.name,
            input: zone.input,
            output: zone.output,
            forward: zone.forward,
            masq: zone.masq ? '1' : '0',
            mtu_fix: zone.mtu ? '1' : '0',
            network: zone.networks.split(/[,\s]+/).filter(Boolean),
          },
        });

        if (zone.forwardTo) {
          await call('uci', 'add', {
            config: 'firewall',
            type: 'forwarding',
            values: { src: zone.name, dest: zone.forwardTo },
          });
        }
      }

      for (const rule of changedRules) {
        await call('uci', 'set', {
          config: 'firewall',
          section: rule.key,
          values: { enabled: rule.enabled ? '1' : '0' },
        });
      }

      for (const rule of newRules) {
        const values = {
          name: rule.name,
          src: rule.src || '*',
          proto: rule.proto ? rule.proto.split(' ') : [],
          target: rule.target,
          enabled: '1',
        };

        if (rule.dest) values.dest = rule.dest;
        if (rule.dest_port) values.dest_port = rule.dest_port;

        const created = await call('uci', 'add', {
          config: 'firewall',
          type: 'rule',
          name: rule.name,
          values,
        });

        if (created?.section) {
          rules.val = rules.val.map((item) =>
            item.key === rule.key ? { ...item, key: created.section } : item,
          );
        }
      }

      if (offloadingChanged) {
        const flow = offloading.val !== 'none';
        const hardwareEnabled = offloading.val === 'hardware';

        await call('uci', 'set', {
          config: 'firewall',
          section: defaultsKey.val,
          values: {
            flow_offloading: flow ? '1' : '0',
            flow_offloading_hw: hardwareEnabled ? '1' : '0',
          },
        });
      }

      await refreshChanges();
      loaded = false;
      await load();
    }

    captureStaged();
    staged.val = t('fw.staged');
  } catch (err) {
    error.val = t('fw.readOnlyError', {
      error: err instanceof Error ? err.message : String(err),
    });
  } finally {
    saving.val = false;
  }
}

/** @returns {HTMLElement} */
function pageContent() {
  return div(
    () => (loading.val ? section({ class: 'panel' }, div({ class: 'empty tall' }, div({ class: 'spinner' }))) : null),
    () => (error.val ? div({ class: 'alert', role: 'alert' }, icon('alert', 16), span(error.val)) : null),
    demoMode
      ? p({ class: 'service-note' }, t('fw.demoNote'))
      : null,
    section(
      { class: 'panel' },
      div({ class: 'panel-h' }, h2(t('fw.offloading'))),
      div(
        { class: 'panel-b' },
        div(
          { class: 'form-row' },
          label({ class: 'lbl' }, t('fw.offloadingType')),
          div(
            { class: 'ctl' },
            select(
              {
                onchange: (/** @type {Event} */ event) => {
                  if (event.target instanceof HTMLSelectElement) {
                    offloading.val = event.target.value;
                  }
                },
              },
              [
                { value: 'none', label: t('fw.none') },
                { value: 'software', label: t('fw.software') },
                { value: 'hardware', label: t('fw.hardware') },
              ].map((item) =>
                option(
                  { value: item.value, selected: offloading.val === item.value },
                  item.label,
                ),
              ),
            ),
          ),
        ),
      ),
    ),
    () =>
      addingZone.val
        ? section(
            { class: 'panel ab-editor' },
            div({ class: 'panel-h' }, h2(t(editingZoneKey.val === 'new' ? 'fw.addZone' : 'fw.editZone'))),
            form(
              { class: 'panel-b', onsubmit: addZone },
              div(
                { class: 'form-row' },
                label({ class: 'lbl', for: 'fw-zone-name' }, t('fw.zoneName')),
                div(
                  { class: 'ctl' },
                  input({
                    id: 'fw-zone-name',
                    type: 'text',
                    value: zoneName,
                    placeholder: 'guest',
                    oninput: (/** @type {Event} */ event) => {
                      if (event.target instanceof HTMLInputElement) zoneName.val = event.target.value;
                    },
                  }),
                ),
              ),
              div(
                { class: 'form-row' },
                label({ class: 'lbl' }, t('fw.policies')),
                div(
                  { class: 'ctl' },
                  select({ onchange: (/** @type {Event} */ event) => {
                    if (event.target instanceof HTMLSelectElement) zoneInput.val = event.target.value;
                  } }, ['ACCEPT', 'REJECT', 'DROP'].map((policy) => option({ value: policy, selected: zoneInput.val === policy }, policy))),
                  select({ onchange: (/** @type {Event} */ event) => {
                    if (event.target instanceof HTMLSelectElement) zoneOutput.val = event.target.value;
                  } }, ['ACCEPT', 'REJECT', 'DROP'].map((policy) => option({ value: policy, selected: zoneOutput.val === policy }, policy))),
                  select({ onchange: (/** @type {Event} */ event) => {
                    if (event.target instanceof HTMLSelectElement) zoneForward.val = event.target.value;
                  } }, ['ACCEPT', 'REJECT', 'DROP'].map((policy) => option({ value: policy, selected: zoneForward.val === policy }, policy))),
                ),
              ),
              div(
                { class: 'form-row' },
                label({ class: 'lbl', for: 'fw-zone-networks' }, t('fw.networks')),
                div(
                  { class: 'ctl' },
                  input({
                    id: 'fw-zone-networks',
                    type: 'text',
                    value: zoneNetworks,
                    placeholder: 'wg0',
                    oninput: (/** @type {Event} */ event) => {
                      if (event.target instanceof HTMLInputElement) zoneNetworks.val = event.target.value;
                    },
                  }),
                ),
              ),
              div(
                { class: 'form-row' },
                label({ class: 'lbl' }, t('fw.masq')),
                div(
                  { class: 'ctl' },
                  label(
                    { class: 'toggle' },
                    input({
                      type: 'checkbox',
                      checked: zoneMasq.val,
                      onchange: (/** @type {Event} */ event) => {
                        if (event.target instanceof HTMLInputElement) zoneMasq.val = event.target.checked;
                      },
                    }),
                    span({ class: 'track' }),
                    span({ class: 'knob' }),
                  ),
                ),
              ),
              div(
                { class: 'form-row' },
                label({ class: 'lbl' }, t('fw.mtuFix')),
                div(
                  { class: 'ctl' },
                  label(
                    { class: 'toggle' },
                    input({
                      type: 'checkbox',
                      checked: zoneMtu.val,
                      onchange: (/** @type {Event} */ event) => {
                        if (event.target instanceof HTMLInputElement) zoneMtu.val = event.target.checked;
                      },
                    }),
                    span({ class: 'track' }),
                    span({ class: 'knob' }),
                  ),
                ),
              ),
              div(
                { class: 'form-row' },
                label({ class: 'lbl', for: 'fw-zone-forward-to' }, t('fw.forwardTo')),
                div(
                  { class: 'ctl' },
                  select(
                    {
                      id: 'fw-zone-forward-to',
                      onchange: (/** @type {Event} */ event) => {
                        if (event.target instanceof HTMLSelectElement) {
                          zoneForwardTo.val = event.target.value;
                        }
                      },
                    },
                    option({ value: '', selected: zoneForwardTo.val === '' }, t('fw.none')),
                    zones.val.map((zone) =>
                      option(
                        { value: zone.name, selected: zoneForwardTo.val === zone.name },
                        zone.name,
                      ),
                    ),
                  ),
                ),
              ),
              () => (zoneError.val ? div({ class: 'alert' }, zoneError.val) : null),
              div(
                { class: 'form-actions' },
                button({ class: 'btn', type: 'button', onclick: () => { addingZone.val = false; zoneError.val = ''; } }, t('common.cancel')),
                button({ class: 'btn primary', type: 'submit' }, t('fw.addZone')),
              ),
            ),
          )
        : div(),
    section(
      { class: 'panel' },
      div(
        { class: 'panel-h' },
        h2(t('fw.zones')),
        button(
          { class: 'btn small', type: 'button', onclick: openAddZone },
          icon('plus', 14),
          t('fw.addZone'),
        ),
      ),
      div(
        { class: 'table-wrap' },
        table(
          thead(
            tr(
              th(t('fw.zone')),
              th(t('fw.forwards')),
              th(t('fw.input')),
              th(t('fw.output')),
              th(t('fw.forward')),
              th(t('fw.masq')),
              th(t('fw.mtuFix')),
              th(t('fw.networks')),
              th({ class: 'actions-col' }),
            ),
          ),
          tbody(
            zones.val.length
              ? zones.val.map((zone) =>
                  tr(
                    td(b(zone.name)),
                    td(
                      div(
                        { class: 'zone-forwards' },
                        zone.forwardTo
                          ? span({ class: 'zone-forward' }, `→ ${zone.forwardTo}`)
                          : span({ class: 'muted' }, '—'),
                      ),
                    ),
                    td(
                      select(
                        {
                          class: 'zone-select',
                          onchange: (/** @type {Event} */ event) => {
                            if (!(event.target instanceof HTMLSelectElement)) return;
                            const input = event.target.value;
                            zones.val = zones.val.map((item) =>
                              item.key === zone.key ? { ...item, input } : item,
                            );
                          },
                        },
                        ['ACCEPT', 'REJECT', 'DROP'].map((policy) =>
                          option(
                            { value: policy, selected: zone.input === policy },
                            policy,
                          ),
                        ),
                      ),
                    ),
                    td(zone.output),
                    td(zone.forward),
                    td(zone.masq ? t('common.yes') : t('common.no')),
                    td(zone.mtu ? t('common.yes') : t('common.no')),
                    td({ class: 'mono' }, zone.networks),
                    td(
                      { class: 'actions-col' },
                      div(
                        { class: 'ab-row-actions' },
                        button(
                          { class: 'icon-btn', type: 'button', title: t('common.edit'), 'aria-label': t('common.edit'), onclick: () => editZone(zone) },
                          icon('edit', 15),
                        ),
                        confirmZoneDelete.val === zone.key
                          ? [
                              button(
                                { class: 'btn small danger', type: 'button', onclick: () => removeZone(zone) },
                                t('fw.confirmDelete'),
                              ),
                              button(
                                { class: 'btn small', type: 'button', onclick: () => { confirmZoneDelete.val = ''; } },
                                t('common.cancel'),
                              ),
                            ]
                          : button(
                              { class: 'icon-btn danger', type: 'button', title: t('common.delete'), 'aria-label': t('common.delete'), onclick: () => { confirmZoneDelete.val = zone.key; } },
                              icon('trash', 15),
                            ),
                      ),
                    ),
                  ),
                )
              : tr(td({ colspan: 9 }, t('fw.noZones'))),
          ),
        ),
      ),
    ),
    () =>
      addingRule.val
        ? section(
            { class: 'panel ab-editor' },
            div({ class: 'panel-h' }, h2(t('fw.addRule'))),
            form(
              { class: 'panel-b', onsubmit: addRule },
              div(
                { class: 'form-row' },
                label({ class: 'lbl', for: 'fw-rule-name' }, t('fw.ruleName')),
                div(
                  { class: 'ctl' },
                  input({
                    id: 'fw-rule-name',
                    type: 'text',
                    value: ruleName,
                    placeholder: 'Allow-VPN-DNS',
                    oninput: (/** @type {Event} */ event) => {
                      if (event.target instanceof HTMLInputElement) ruleName.val = event.target.value;
                    },
                  }),
                ),
              ),
              div(
                { class: 'form-row' },
                label({ class: 'lbl' }, t('fw.source')),
                div(
                  { class: 'ctl' },
                  select(
                    { onchange: (/** @type {Event} */ event) => {
                      if (event.target instanceof HTMLSelectElement) ruleSrc.val = event.target.value;
                    } },
                    zoneChoices().map((item) =>
                      option({ value: item.value, selected: ruleSrc.val === item.value }, item.label),
                    ),
                  ),
                ),
              ),
              div(
                { class: 'form-row' },
                label({ class: 'lbl' }, t('fw.destination')),
                div(
                  { class: 'ctl' },
                  select(
                    { onchange: (/** @type {Event} */ event) => {
                      if (event.target instanceof HTMLSelectElement) ruleDest.val = event.target.value;
                    } },
                    zoneChoices().map((item) =>
                      option({ value: item.value, selected: ruleDest.val === item.value }, item.label),
                    ),
                  ),
                ),
              ),
              div(
                { class: 'form-row' },
                label({ class: 'lbl' }, t('fw.protocol')),
                div(
                  { class: 'ctl' },
                  select(
                    { onchange: (/** @type {Event} */ event) => {
                      if (event.target instanceof HTMLSelectElement) ruleProto.val = event.target.value;
                    } },
                    [
                      { value: '', label: t('fw.anyProtocol') },
                      { value: 'tcp', label: 'TCP' },
                      { value: 'udp', label: 'UDP' },
                      { value: 'tcp udp', label: 'TCP + UDP' },
                      { value: 'icmp', label: 'ICMP' },
                    ].map((item) =>
                      option({ value: item.value, selected: ruleProto.val === item.value }, item.label),
                    ),
                  ),
                ),
              ),
              div(
                { class: 'form-row' },
                label({ class: 'lbl', for: 'fw-rule-port' }, t('fw.port')),
                div(
                  { class: 'ctl' },
                  input({
                    id: 'fw-rule-port',
                    type: 'text',
                    inputmode: 'numeric',
                    value: rulePort,
                    placeholder: '53',
                    oninput: (/** @type {Event} */ event) => {
                      if (event.target instanceof HTMLInputElement) rulePort.val = event.target.value;
                    },
                  }),
                ),
              ),
              div(
                { class: 'form-row' },
                label({ class: 'lbl' }, t('fw.target')),
                div(
                  { class: 'ctl' },
                  select(
                    { onchange: (/** @type {Event} */ event) => {
                      if (event.target instanceof HTMLSelectElement) ruleTarget.val = event.target.value;
                    } },
                    ['ACCEPT', 'REJECT', 'DROP'].map((target) =>
                      option({ value: target, selected: ruleTarget.val === target }, target),
                    ),
                  ),
                ),
              ),
              () => (ruleError.val ? div({ class: 'alert' }, ruleError.val) : null),
              div(
                { class: 'form-actions' },
                button({ class: 'btn', type: 'button', onclick: () => { addingRule.val = false; ruleError.val = ''; } }, t('common.cancel')),
                button({ class: 'btn primary', type: 'submit' }, t('fw.addRule')),
              ),
            ),
          )
        : div(),
    section(
      { class: 'panel' },
      div(
        { class: 'panel-h' },
        h2(t('fw.rules')),
        button(
          { class: 'btn small', type: 'button', onclick: openAddRule },
          icon('plus', 14),
          t('fw.addRule'),
        ),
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
              ? rules.val.map((rule, index) =>
                  tr(
                    td(
                      div(
                        { class: 'rule-name' },
                        b(rule.name || rule.key),
                      ),
                    ),
                    td(zoneLabel(rule.src)),
                    td(zoneLabel(rule.dest)),
                    td({ class: 'mono' }, rule.proto),
                    td({ class: 'mono' }, rule.dest_port || '—'),
                    td({ class: 'mono' }, rule.target),
                    td(
                      label(
                        { class: 'toggle' },
                        input({
                          type: 'checkbox',
                          checked: rule.enabled,
                          onchange: (/** @type {Event} */ event) => {
                            if (event.target instanceof HTMLInputElement) {
                              toggleRule(index, event.target.checked);
                            }
                          },
                        }),
                        span({ class: 'track' }),
                        span({ class: 'knob' }),
                      ),
                    ),
                  ),
                )
              : tr(td({ colspan: 7 }, t('fw.noRules'))),
          ),
        ),
      ),
    ),
    () => (staged.val ? div({ class: 'service-saved' }, icon('check', 15), span(staged)) : null),
    div(
      { class: 'service-actions' },
      button(
        { class: 'btn primary', type: 'button', disabled: saving, onclick: save },
        icon('check', 16),
        () => (saving.val ? t('common.saving') : t('common.save')),
      ),
    ),
  );
}

/** @returns {HTMLElement} */
export function firewallPage() {
  void load();

  return div(
    div(
      { class: 'page-head' },
      div(
        div({ class: 'breadcrumb' }, t('nav.network')),
        h2({ class: 'page-title' }, t('fw.title')),
        p({ class: 'page-sub' }, t('fw.subtitle')),
      ),
    ),
    () => pageContent(),
  );
}
