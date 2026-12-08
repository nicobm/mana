// @ts-check

import van from '../vendor/van.js';
import { markDemoChange, refreshChanges } from './changes.js';
import { demoMode } from './demo.js';
import { t } from './i18n.js';
import { call, callLong } from './rpc.js';

/**
 * @typedef {'text' | 'password' | 'select' | 'toggle'} FieldType
 *
 * @typedef {object} ServiceField
 * @property {string} key
 * @property {string} label
 * @property {FieldType} type
 * @property {string} [placeholder]
 * @property {{ value: string, label: string }[]} [options]
 *
 * @typedef {Record<string, string | boolean>} ServiceValues
 *
 * @typedef {object} Service
 * @property {string} id
 * @property {string} path
 * @property {string} title
 * @property {string} icon
 * @property {string} pkg
 * @property {string} [packageLabel]
 * @property {string} [missingText]
 * @property {string[]} [requiredPackages]
 * @property {string[]} [anyPackages]
 * @property {string[]} [installPackages]
 * @property {string} config
 * @property {string} [section]
 * @property {boolean} [loaded]
 * @property {string} [classic]
 * @property {string} description
 * @property {ServiceField[]} fields
 * @property {string[]} summaryKeys
 * @property {import('../vendor/van.js').State<ServiceValues>} values
 * @property {import('../vendor/van.js').State<boolean>} installing
 * @property {import('../vendor/van.js').State<boolean>} uninstalling
 * @property {import('../vendor/van.js').State<string>} installError
 */

/** @type {Service[]} */
export const SERVICES = [
  {
    id: 'ddns',
    path: '/ddns',
    title: 'service.ddns.title',
    icon: 'globe',
    pkg: 'luci-app-ddns',
    packageLabel: 'ddns-scripts',
    missingText: 'service.missing.ddns',
    requiredPackages: ['luci-app-ddns', 'ddns-scripts'],
    config: 'ddns',
    classic: 'admin/services/ddns',
    description: 'service.ddns.description',
    fields: [
      { key: 'enabled', label: 'field.enabled', type: 'toggle' },
      {
        key: 'provider',
        label: 'field.provider',
        type: 'select',
        options: [
          { value: 'duckdns.org', label: 'option.duckdns' },
          { value: 'no-ip.com', label: 'option.noip' },
          { value: 'cloudflare.com', label: 'option.cloudflare' },
        ],
      },
      {
        key: 'lookup_host',
        label: 'field.lookup_host',
        type: 'text',
        placeholder: 'placeholder.lookupHost',
      },
      {
        key: 'domain',
        label: 'field.domain',
        type: 'text',
        placeholder: 'placeholder.domain',
      },
      {
        key: 'username',
        label: 'field.username',
        type: 'text',
        placeholder: 'placeholder.username',
      },
      {
        key: 'password',
        label: 'field.password',
        type: 'password',
        placeholder: 'placeholder.token',
      },
      { key: 'use_https', label: 'field.use_https', type: 'toggle' },
    ],
    summaryKeys: ['provider', 'lookup_host', 'use_https'],
    values: van.state({
      enabled: true,
      provider: 'duckdns.org',
      lookup_host: 'example.duckdns.org',
      domain: 'example',
      username: 'example.duckdns.org',
      password: 'demo-token',
      use_https: true,
    }),
    installing: van.state(false),
    uninstalling: van.state(false),
    installError: van.state(''),
  },
  {
    id: 'dns',
    path: '/dns',
    title: 'service.dns.title',
    icon: 'system',
    pkg: 'luci-app-https-dns-proxy',
    packageLabel: 'https-dns-proxy',
    missingText: 'service.missing.dns',
    requiredPackages: ['luci-app-https-dns-proxy', 'https-dns-proxy'],
    config: 'https-dns-proxy',
    classic: 'admin/services/https-dns-proxy',
    description: 'service.dns.description',
    fields: [
      { key: 'enabled', label: 'field.enabled', type: 'toggle' },
      {
        key: 'resolver',
        label: 'field.resolver',
        type: 'text',
        placeholder: 'placeholder.dohUrl',
      },
      {
        key: 'bootstrap',
        label: 'field.bootstrap',
        type: 'text',
        placeholder: 'placeholder.bootstrap',
      },
      {
        key: 'listen_addr',
        label: 'field.listen_addr',
        type: 'text',
        placeholder: 'placeholder.listenAddr',
      },
      {
        key: 'listen_port',
        label: 'field.listen_port',
        type: 'text',
        placeholder: 'placeholder.portDdns',
      },
      { key: 'force_dns', label: 'field.force_dns', type: 'toggle' },
    ],
    summaryKeys: ['resolver', 'listen_port', 'force_dns'],
    values: van.state({
      enabled: true,
      resolver: 'https://doh.example.net/dns-query',
      bootstrap: '192.0.2.1',
      listen_addr: '127.0.0.1',
      listen_port: '5053',
      force_dns: true,
    }),
    installing: van.state(false),
    uninstalling: van.state(false),
    installError: van.state(''),
  },
  {
    id: 'wireguard',
    path: '/wireguard',
    title: 'service.wireguard.title',
    icon: 'network',
    pkg: 'luci-proto-wireguard',
    packageLabel: 'luci-proto-wireguard',
    missingText: 'service.missing.wireguard',
    config: 'network',
    classic: 'admin/network/wireguard',
    description: 'service.wireguard.description',
    fields: [
      { key: 'enabled', label: 'field.enabled', type: 'toggle' },
      {
        key: 'listen_port',
        label: 'field.listen_port',
        type: 'text',
        placeholder: 'placeholder.wgPort',
      },
      {
        key: 'address',
        label: 'field.address',
        type: 'text',
        placeholder: 'placeholder.wgAddress',
      },
    ],
    summaryKeys: ['listen_port', 'address', 'peers'],
    values: van.state({
      enabled: true,
      listen_port: '53320',
      address: '10.8.0.1/24',
      peers: '3',
      keepalive: '25',
    }),
    installing: van.state(false),
    uninstalling: van.state(false),
    installError: van.state(''),
  },
  {
    id: 'adblock',
    path: '/adblock',
    title: 'service.adblock.title',
    icon: 'firewall',
    pkg: 'luci-app-adblock-fast',
    packageLabel: 'adblock-fast',
    missingText: 'service.missing.adblock',
    requiredPackages: ['luci-app-adblock-fast', 'adblock-fast'],
    config: 'adblock-fast',
    classic: 'admin/services/adblock-fast',
    description: 'service.adblock.description',
    fields: [
      { key: 'enabled', label: 'field.enabled', type: 'toggle' },
      {
        key: 'list',
        label: 'field.list',
        type: 'select',
        options: [
          { value: 'hagezi-pro', label: 'option.hageziPro' },
          { value: 'hagezi-normal', label: 'option.hageziNormal' },
          { value: 'oisd-big', label: 'option.oisdBig' },
        ],
      },
      {
        key: 'update_interval',
        label: 'field.update_interval',
        type: 'select',
        options: [
          { value: 'daily', label: 'option.daily' },
          { value: 'weekly', label: 'option.weekly' },
          { value: 'manual', label: 'option.manual' },
        ],
      },
    ],
    summaryKeys: ['list', 'update_interval', 'enabled'],
    values: van.state({
      enabled: true,
      list: 'hagezi-pro',
      update_interval: 'daily',
    }),
    installing: van.state(false),
    uninstalling: van.state(false),
    installError: van.state(''),
  },
  {
    id: 'chrony',
    path: '/chrony',
    title: 'service.chrony.title',
    icon: 'clock',
    pkg: 'luci-app-chrony',
    packageLabel: 'chrony-nts',
    missingText: 'service.missing.chrony',
    // Chrony-NTS is two packages: the LuCI app and the NTS-enabled daemon.
    requiredPackages: ['luci-app-chrony', 'chrony-nts'],
    installPackages: ['luci-app-chrony', 'chrony-nts'],
    config: 'chrony',
    classic: 'admin/services/chrony',
    description: 'service.chrony.description',
    fields: [
      { key: 'enabled', label: 'field.enabled', type: 'toggle' },
      {
        key: 'server',
        label: 'field.server',
        type: 'text',
        placeholder: 'placeholder.chronyServer',
      },
      { key: 'iburst', label: 'field.iburst', type: 'toggle' },
      { key: 'nts', label: 'field.nts', type: 'toggle' },
    ],
    summaryKeys: ['server', 'nts', 'enabled'],
    values: van.state({
      enabled: true,
      server: 'time.cloudflare.com',
      iburst: true,
      nts: true,
    }),
    installing: van.state(false),
    uninstalling: van.state(false),
    installError: van.state(''),
  },
];

/**
 * SSH/ttyd lives under System, but shares the same install gate and form.
 *
 * @type {Service}
 */
export const SSH_SERVICE = {
  id: 'ssh',
  path: '/ssh',
  title: 'service.ssh.title',
  icon: 'terminal',
  pkg: 'ttyd',
  packageLabel: 'ttyd',
  missingText: 'service.missing.ssh',
  config: 'ttyd',
  description: 'service.ssh.description',
  fields: [
    { key: 'enabled', label: 'field.enabled', type: 'toggle' },
    {
      key: 'port',
      label: 'field.port',
      type: 'text',
      placeholder: 'placeholder.ttydPort',
    },
    {
      key: 'bind',
      label: 'field.bind',
      type: 'select',
      options: [
        { value: 'lan', label: 'option.bindLan' },
        { value: 'wg', label: 'option.bindWg' },
      ],
    },
  ],
  summaryKeys: ['port', 'bind'],
  values: van.state({
    enabled: true,
    port: '7681',
    bind: 'lan',
  }),
  installing: van.state(false),
  uninstalling: van.state(false),
  installError: van.state(''),
};

if (!demoMode) {
  for (const service of [...SERVICES, SSH_SERVICE]) {
    service.values.val = {};
  }
}

/** @type {import('../vendor/van.js').State<Set<string>>} */
export const installedPackages = van.state(new Set());
export const packagesLoaded = van.state(false);
/** @type {import('../vendor/van.js').State<string | null>} */
export const packagesError = van.state(null);
/** @type {import('../vendor/van.js').State<Record<string, any> | null>} */
export const ddnsStatus = van.state(null);
/** @type {import('../vendor/van.js').State<string>} */
export const serviceError = van.state('');

/**
 * @typedef {object} InstallLog
 * @property {string} title
 * @property {string} text
 * @property {boolean} running
 * @property {boolean} [error]
 */

/** @type {import('../vendor/van.js').State<InstallLog | null>} */
export const installLog = van.state(null);

/** @returns {void} */
export function clearInstallLog() {
  installLog.val = null;
}

let packagesLoadedAt = 0;
/** @type {Promise<void> | null} */
let packagesRequest = null;

/**
 * All packages a service needs before its page can work.
 *
 * @param {Service} service
 * @returns {string[]}
 */
export function servicePackages(service) {
  return service.requiredPackages ?? [service.pkg];
}

/**
 * Packages installed by the install button. Kept separate from the gate so a
 * service can install more than it requires to be considered present.
 *
 * @param {Service} service
 * @returns {string[]}
 */
export function installPackages(service) {
  return service.installPackages ?? service.requiredPackages ?? [service.pkg];
}

/**
 * Reload the package list when a service page is opened. LuCI removes a
 * module's menu entry as soon as its package is gone; mana keeps the entry as
 * an install shortcut, so the install gate has to be re-evaluated.
 *
 * @param {number} [maxAgeMs]
 * @returns {Promise<void>}
 */
export async function ensurePackagesFresh(maxAgeMs = 20_000) {
  if (demoMode) return;
  if (packagesRequest) return packagesRequest;
  if (packagesLoaded.val && Date.now() - packagesLoadedAt < maxAgeMs) return;

  packagesRequest = loadInstalledPackages().finally(() => {
    packagesRequest = null;
  });

  return packagesRequest;
}

/**
 * @param {string} stdout
 * @returns {Set<string>}
 */
function parseInstalled(stdout) {
  const text = stdout.trim();
  const names = new Set();

  if (text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item.name === 'string') names.add(item.name);
        }
      }
      return names;
    } catch {
      // Fall through to the opkg parser.
    }
  }

  for (const match of text.matchAll(/^Package:\s*(\S+)/gm)) {
    names.add(match[1]);
  }

  return names;
}

/**
 * @returns {Promise<void>}
 */
export async function loadInstalledPackages() {
  if (demoMode) {
    // The demo starts like a fresh router: no optional service is installed.
    // Production reads the real package list and never installs on its own.
    installedPackages.val = new Set();
    packagesLoaded.val = true;
    packagesError.val = null;
    return;
  }

  try {
    const result = await call('file', 'exec', {
      command: '/usr/libexec/package-manager-call',
      params: ['list-installed'],
    });

    if (!result || result.code !== 0) {
      throw new Error(result?.stderr || 'Could not read the package list.');
    }

    installedPackages.val = parseInstalled(String(result.stdout ?? ''));
    packagesError.val = null;
  } catch (error) {
    packagesError.val = error instanceof Error ? error.message : String(error);
  } finally {
    packagesLoadedAt = Date.now();
    packagesLoaded.val = true;
  }
}

/**
 * Load the real UCI values of a service that already has a mapping.
 * Demo values are already in the synthetic state.
 *
 * @param {Service} service
 * @returns {Promise<void>}
 */
export async function loadServiceConfig(service) {
  serviceError.val = '';

  if (service.loaded) return;
  if (demoMode && service.id !== 'wireguard') return;
  if (service.id === 'ssh') return loadTtyd(service);
  if (service.id === 'wireguard') return loadWireguard(service);
  if (service.id !== 'ddns') return;

  try {
    const configReply = await call('uci', 'get', { config: 'ddns' });
    const values = configReply?.values ?? {};

    let statusReply = null;
    try {
      statusReply = await call('luci.ddns', 'get_services_status');
    } catch {
      // Services can still be edited if the status helper is unavailable.
    }
    const section = Object.entries(values).find(
      ([key, value]) =>
        key !== 'global' &&
        value &&
        typeof value === 'object' &&
        ('service_name' in value || 'lookup_host' in value || 'update_url' in value),
    );

    service.loaded = true;
    if (!section) return;

    service.section = section[0];
    const config = /** @type {Record<string, any>} */ (section[1]);
    service.values.val = {
      enabled: config.enabled == null ? true : String(config.enabled) !== '0',
      provider: String(config.service_name ?? 'duckdns.org'),
      lookup_host: String(config.lookup_host ?? ''),
      domain: String(config.domain ?? ''),
      username: String(config.username ?? ''),
      password: String(config.password ?? ''),
      use_https: config.use_https === '1' || config.use_https === true,
    };

    const status = statusReply?.[section[0]];
    if (status) ddnsStatus.val = status;
  } catch (error) {
    service.loaded = true;
    serviceError.val = error instanceof Error ? error.message : String(error);
  }
}

/**
 * Read the real WireGuard interface from UCI.
 *
 * @param {Service} service
 * @returns {Promise<void>}
 */
async function loadWireguard(service) {
  try {
    const [configReply, wgReply] = await Promise.all([
      call('uci', 'get', { config: 'network' }),
      call('luci.wireguard', 'getWgInstances').catch(() => null),
    ]);
    const values = configReply?.values ?? {};
    const entry = Object.entries(values).find(
      ([, value]) =>
        value &&
        typeof value === 'object' &&
        /** @type {Record<string, any>} */ (value).proto === 'wireguard',
    );

    service.loaded = true;

    if (!entry) {
      service.values.val = {
        enabled: false,
        listen_port: '',
        address: '',
        peers: '0',
      };
      return;
    }

    service.section = entry[0];
    const config = /** @type {Record<string, any>} */ (entry[1]);
    const peers = wgReply?.[entry[0]]?.peers;

    service.values.val = {
      enabled: String(config.disabled ?? '0') !== '1',
      listen_port: String(config.listen_port ?? ''),
      address: Array.isArray(config.addresses)
        ? config.addresses.join(', ')
        : String(config.addresses ?? ''),
      peers: String(Array.isArray(peers) ? peers.length : 0),
    };
  } catch (error) {
    service.loaded = true;
    serviceError.val = error instanceof Error ? error.message : String(error);
  }
}

/**
 * Stage the WireGuard interface. Keys and peers keep their own UI.
 *
 * @param {Service} service
 * @param {ServiceValues} values
 * @returns {Promise<void>}
 */
async function saveWireguard(service, values) {
  if (!service.section) {
    throw new Error('No WireGuard interface is configured on this router.');
  }

  await call('uci', 'set', {
    config: 'network',
    section: service.section,
    values: {
      disabled: values.enabled ? '0' : '1',
      listen_port: String(values.listen_port ?? '').trim(),
      addresses: String(values.address ?? '')
        .split(/[,\s]+/)
        .filter(Boolean),
    },
  });

  await refreshChanges();
  service.values.val = { ...values };
}

/**
 * The OpenWrt ttyd package starts on `@lan` with `/bin/login` by default.
 * Keep that contract and never invent a ttyd password: the terminal opens the
 * normal OpenWrt login.
 *
 * @param {Service} service
 * @returns {Promise<void>}
 */
async function loadTtyd(service) {
  try {
    const reply = await call('uci', 'get', { config: 'ttyd' });
    const values = reply?.values ?? {};
    const entry =
      Object.entries(values).find(
        ([, value]) =>
          value &&
          typeof value === 'object' &&
          ('command' in value || 'interface' in value || 'port' in value),
      ) ?? ['@ttyd[0]', {}];

    service.section = entry[0];
    service.loaded = true;

    const config = /** @type {Record<string, any>} */ (entry[1]);
    const iface = String(config.interface ?? '@lan');
    service.values.val = {
      enabled: config.enable == null ? true : String(config.enable) !== '0',
      port: String(config.port ?? '7681'),
      bind: iface.includes('wg') ? 'wg' : 'lan',
    };
  } catch (error) {
    service.loaded = true;
    serviceError.val = error instanceof Error ? error.message : String(error);
  }
}

/**
 * Keep the input rule for WireGuard peers in sync. The guide's vpn zone has
 * input=drop, so binding ttyd to wg0 is not enough on its own.
 *
 * @param {string} port
 * @param {boolean} enabled
 * @returns {Promise<void>}
 */
async function stageTtydRule(port, enabled) {
  const reply = await call('uci', 'get', { config: 'firewall' });
  const values = reply?.values ?? {};
  const rule = Object.entries(values).find(
    ([, value]) => value && typeof value === 'object' && value.name === 'Allow-ttyd',
  );
  const hasVpnZone = Object.values(values).some(
    (value) =>
      value &&
      typeof value === 'object' &&
      value.name === 'vpn' &&
      'input' in value,
  );

  if (enabled && !hasVpnZone) throw new Error(t('service.ttydNoVpn'));

  const ruleValues = {
    name: 'Allow-ttyd',
    src: 'vpn',
    proto: 'tcp',
    dest_port: port,
    target: 'ACCEPT',
    enabled: enabled ? '1' : '0',
  };

  if (rule) {
    await call('uci', 'set', {
      config: 'firewall',
      section: rule[0],
      values: ruleValues,
    });
  } else if (enabled) {
    await call('uci', 'add', {
      config: 'firewall',
      type: 'rule',
      name: 'Allow-ttyd',
      values: ruleValues,
    });
  }
}

/**
 * @param {Service} service
 * @param {ServiceValues} values
 * @returns {Promise<void>}
 */
async function saveTtyd(service, values) {
  const port = String(values.port ?? '7681').trim();
  const portNumber = Number(port);

  if (!/^\d+$/.test(port) || portNumber < 1 || portNumber > 65535) {
    throw new Error(t('service.ttydBadPort'));
  }

  let iface = '@lan';

  if (values.bind === 'wg') {
    const dump = await call('network.interface', 'dump');
    const interfaces = dump?.interface ?? [];
    const hasWg = interfaces.some(
      (/** @type {Record<string, any>} */ item) =>
        item.interface === 'wg0' || item['.name'] === 'wg0',
    );

    if (!hasWg) throw new Error(t('service.ttydNoWg'));
    iface = '@wg0';
  }

  const uciValues = {
    enable: values.enabled ? '1' : '0',
    port,
    interface: iface,
    command: '/bin/login',
  };

  if (service.section) {
    await call('uci', 'set', {
      config: 'ttyd',
      section: service.section,
      values: uciValues,
    });
  } else {
    const created = await call('uci', 'add', {
      config: 'ttyd',
      type: 'ttyd',
      name: 'ttyd',
      values: uciValues,
    });
    service.section = created?.section ?? 'ttyd';
  }

  await stageTtydRule(port, values.bind === 'wg');
  await refreshChanges();
  service.values.val = { ...values, port };
}

/**
 * Stage the real DDNS service. Only the first service section is edited for
 * now; creating one uses the guide's `myddns` name.
 *
 * @param {Service} service
 * @param {ServiceValues} values
 * @returns {Promise<void>}
 */
async function saveDdns(service, values) {
  const uciValues = {
    enabled: values.enabled ? '1' : '0',
    service_name: String(values.provider ?? 'duckdns.org'),
    lookup_host: String(values.lookup_host ?? '').trim(),
    domain: String(values.domain ?? '').trim(),
    username: String(values.username ?? '').trim(),
    password: String(values.password ?? ''),
    use_https: values.use_https ? '1' : '0',
  };

  if (service.section) {
    await call('uci', 'set', {
      config: 'ddns',
      section: service.section,
      values: uciValues,
    });
  } else {
    const created = await call('uci', 'add', {
      config: 'ddns',
      type: 'service',
      name: 'myddns',
      values: {
        ...uciValues,
        interface: 'wan',
        ip_source: 'network',
        ip_network: 'wan',
        check_interval: '10',
        check_unit: 'minutes',
        force_interval: '72',
        force_unit: 'hours',
        retry_interval: '60',
        retry_unit: 'seconds',
        retry_max_count: '0',
        use_logfile: '1',
      },
    });

    service.section = created?.section ?? 'myddns';
  }

  await refreshChanges();
  service.values.val = { ...values };
}

/**
 * @param {Service} service
 * @returns {boolean}
 */
export function isInstalled(service) {
  const required = servicePackages(service).every((pkg) =>
    installedPackages.val.has(pkg),
  );
  const alternative =
    !service.anyPackages?.length ||
    service.anyPackages.some((pkg) => installedPackages.val.has(pkg));

  return required && alternative;
}

/**
 * @param {Service} service
 * @returns {Promise<void>}
 */
export async function installService(service) {
  if (service.installing.val) return;

  service.installError.val = '';
  service.installing.val = true;

  const packages = installPackages(service);
  const title = t('service.installLogTitle', {
    pkg: service.packageLabel ?? service.pkg,
  });

  installLog.val = {
    title,
    text: `$ package-manager-call install ${packages.join(' ')}`,
    running: true,
  };

  try {
    if (demoMode) {
      const lines = [
        t('service.installDownloading'),
        ...packages.map((pkg) => t('service.installPackageLine', { pkg })),
        t('service.installConfiguring'),
        t('service.installDone'),
      ];

      for (const line of lines) {
        await new Promise((resolve) => setTimeout(resolve, 320));
        const current = /** @type {InstallLog | null} */ (installLog.val);
        if (!current) break;
        installLog.val = {
          ...current,
          text: `${current.text}\n${line}`,
        };
      }
    } else {
      const result = await callLong('file', 'exec', {
        command: '/usr/libexec/package-manager-call',
        params: ['install', ...packages],
      });

      const text = [
        installLog.val?.text,
        result?.pkmcmd,
        result?.stdout,
        result?.stderr,
      ]
        .filter(Boolean)
        .join('\n')
        .trim();

      installLog.val = {
        title,
        text: text || t('service.installNoOutput'),
        running: false,
        error: !result || result.code !== 0,
      };

      if (!result || result.code !== 0) {
        throw new Error(result?.stderr || `Could not install ${service.pkg}.`);
      }

      await loadInstalledPackages();
    }

    installedPackages.val = new Set([...installedPackages.val, ...packages]);

    // Read the config created by the package (ttyd ships a default one).
    service.loaded = false;
    await loadServiceConfig(service);

    if (installLog.val) {
      installLog.val = { ...installLog.val, running: false };
    }
  } catch (error) {
    service.installError.val = error instanceof Error ? error.message : String(error);

    if (installLog.val) {
      installLog.val = {
        ...installLog.val,
        running: false,
        error: true,
        text: `${installLog.val.text}\n${service.installError.val}`.trim(),
      };
    }
  } finally {
    service.installing.val = false;
  }
}

/**
 * Remove every package that makes up a service. Mirrors the package manager
 * action used by the LuCI package page.
 *
 * @param {Service} service
 * @returns {Promise<void>}
 */
export async function uninstallService(service) {
  if (service.uninstalling.val) return;

  service.uninstalling.val = true;
  service.installError.val = '';

  try {
    const packages = [
      ...new Set([
        ...installPackages(service),
        ...servicePackages(service),
        ...(service.anyPackages ?? []),
      ]),
    ];

    if (demoMode) {
      await new Promise((resolve) => setTimeout(resolve, 700));
    } else {
      for (const pkg of packages) {
        if (!installedPackages.val.has(pkg)) continue;

        const result = await callLong('file', 'exec', {
          command: '/usr/libexec/package-manager-call',
          params: ['remove', '--force-removal-of-dependent-packages', pkg],
        });

        if (!result || result.code !== 0) {
          throw new Error(result?.stderr || `Could not remove ${pkg}.`);
        }
      }

      await loadInstalledPackages();
    }

    const next = new Set(installedPackages.val);
    for (const pkg of packages) next.delete(pkg);
    installedPackages.val = next;
    service.loaded = false;
  } catch (error) {
    service.installError.val = error instanceof Error ? error.message : String(error);
    throw error;
  } finally {
    service.uninstalling.val = false;
  }
}

/**
 * Run an init action for a procd service.
 *
 * @param {string} name
 * @param {'start' | 'stop' | 'restart' | 'enable' | 'disable'} action
 * @returns {Promise<void>}
 */
export async function runInitAction(name, action) {
  if (demoMode) {
    await new Promise((resolve) => setTimeout(resolve, 350));
    return;
  }

  const result = await call('rc', 'init', { name, action });

  if (result && result.result === false) {
    throw new Error(`The ${name} service rejected ${action}.`);
  }
}

/**
 * Stages changes. It never applies them; the global changes bar does that.
 *
 * @param {Service} service
 * @param {ServiceValues} values
 * @returns {Promise<void>}
 */
export async function saveService(service, values) {
  if (!demoMode) {
    if (service.id === 'ddns') return saveDdns(service, values);
    if (service.id === 'ssh') return saveTtyd(service, values);
    if (service.id === 'wireguard') return saveWireguard(service, values);
    throw new Error('The real UCI mapping is not implemented yet.');
  }

  await new Promise((resolve) => setTimeout(resolve, 350));
  service.values.val = { ...values };

  const section = service.section ?? service.id;
  const lines = Object.entries(values).map(([key, value]) => {
    const text = Array.isArray(value)
      ? value.join(' ')
      : typeof value === 'boolean'
        ? value
          ? '1'
          : '0'
        : String(value);
    return `uci set ${service.config}.${section}.${key}='${text}'`;
  });

  markDemoChange(service.config, lines);
}

/**
 * @param {Service} service
 * @param {string} key
 * @returns {string}
 */
export function displayValue(service, key) {
  const value = service.values.val[key];
  const field = service.fields.find((item) => item.key === key);

  if (typeof value === 'boolean') return value ? t('common.yes') : t('common.no');

  if (field?.type === 'select') {
    const option = field.options?.find((item) => item.value === value);
    return option ? t(option.label) : String(value);
  }

  if (key === 'password') return value ? '••••••' : '—';

  return value ? String(value) : '—';
}

/**
 * @param {Service} service
 * @returns {{ label: string, value: string }[]}
 */
export function summaryRows(service) {
  const rows = service.summaryKeys.map((key) => ({
    label: t(`field.${key}`),
    value: displayValue(service, key),
  }));

  if (service.id === 'ddns' && ddnsStatus.val) {
    const status = ddnsStatus.val;
    const running = Boolean(status.pid);
    const detail = running
      ? [t('field.running'), status.ip].filter(Boolean).join(' · ')
      : t('field.stopped');

    rows.unshift({ label: t('field.status'), value: detail });
  }

  return rows;
}
