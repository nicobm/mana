import van from '../vendor/van.js';
import { t } from '../lib/i18n.js';
import { icon } from './icons.js';

const { div, section, h2, p, span, a } = van.tags;

/**
 * @typedef {object} PageHeaderOptions
 * @property {string} [breadcrumb]
 * @property {() => string} title
 * @property {() => string} [sub]
 * @property {() => boolean} [running]
 * @property {() => string} [statusLabel]
 * @property {() => string} [version]
 * @property {() => string} [meta]
 * @property {() => Node} [tools]
 */

/**
 * Shared page head for every read-only page: breadcrumb, title, optional live
 * status, description, version, metadata and optional page tools.
 *
 * @param {PageHeaderOptions} options
 * @returns {HTMLElement}
 */
export function pageHeader(options) {
  const {
    breadcrumb = '',
    title,
    sub,
    running,
    statusLabel,
    version,
    meta,
    tools,
  } = options;

  return div(
    { class: 'page-head service-page-head' },
    div(
      { class: 'service-head-info' },
      div({ class: 'breadcrumb' }, breadcrumb),
      div(
        { class: 'service-head-title' },
        h2({ class: 'page-title' }, () => title()),
        running && statusLabel
          ? span(
              { class: () => `badge ${running() ? 'ok' : 'off'}` },
              span({ class: 'dot' }),
              () => statusLabel(),
            )
          : null,
      ),
      sub ? p({ class: 'page-sub' }, () => sub()) : null,
      version || meta
        ? div(
            { class: 'service-head-meta' },
            version
              ? span(
                  { class: 'mono' },
                  () => {
                    const value = version();
                    return value ? t('common.version', { version: value }) : '';
                  },
                )
              : null,
            meta ? span(() => meta()) : null,
          )
        : null,
    ),
    tools ? div({ class: 'service-head-actions' }, tools()) : null,
  );
}

/**
 * @typedef {object} ServiceHeaderOptions
 * @property {import('../lib/services.js').Service} service
 * @property {string} [breadcrumb]
 * @property {() => string} [title]
 * @property {() => string} [sub]
 * @property {() => boolean} [running]
 * @property {() => string} [statusLabel]
 * @property {() => string} [version]
 * @property {() => string} [meta]
 * @property {() => Node} [tools]
 */

/**
 * @param {ServiceHeaderOptions} options
 * @returns {HTMLElement}
 */
export function serviceHeader(options) {
  const { service, breadcrumb, title, sub, running, statusLabel, version, meta, tools } = options;

  return pageHeader({
    breadcrumb: breadcrumb ?? t('service.servicesBreadcrumb'),
    title: title ?? (() => t(service.title)),
    sub: sub ?? (() => t(service.description)),
    running,
    statusLabel,
    version,
    meta,
    tools,
  });
}

/**
 * @param {string} title
 * @returns {HTMLElement}
 */
export function placeholderPage(title) {
  return div(
    pageHeader({
      title: () => title,
      sub: () => t('common.notMigrated'),
    }),
    section(
      { class: 'panel' },
      div(
        { class: 'empty tall' },
        icon('system', 26),
        p(t('common.useClassic')),
        a(
          { class: 'btn', href: '/cgi-bin/luci/' },
          t('common.openInClassic', { title }),
          icon('external', 15),
        ),
      ),
    ),
  );
}
