// @ts-check

import van from '../vendor/van.js';
import { icon } from '../components/icons.js';
import { refreshControl } from '../components/refresh-control.js';
import { pageHeader } from '../components/service-page.js';
import { t } from '../lib/i18n.js';
import { route } from '../lib/router.js';
import {
  loadSystemLog,
  logEntries,
  logError,
  logLoaded,
  logLoading,
  logUpdatedAt,
} from '../lib/system-log.js';

const { div, section, h2, p, span, button, input, select, option } = van.tags;

const SEVERITIES = ['emerg', 'alert', 'crit', 'err', 'warn', 'notice', 'info', 'debug'];

const search = van.state('');
const severityFilter = van.state('all');
const live = van.state(false);

let heartbeat = false;
let forceScroll = true;

/** @returns {void} */
function toggleLive() {
  live.val = !live.val;
  if (live.val) void loadSystemLog();
}

/** @returns {HTMLElement} */
function logTools() {
  return div(
    { class: 'head-tools' },
    button(
      {
        class: () => `btn small${live.val ? ' primary' : ''}`,
        type: 'button',
        onclick: toggleLive,
      },
      () => icon(live.val ? 'pause' : 'play', 14),
      () => (live.val ? t('log.pauseLive') : t('log.enableLive')),
    ),
    button(
      {
        class: 'btn small',
        type: 'button',
        disabled: () => logLoading.val,
        onclick: () => void loadSystemLog(),
      },
      icon('refresh', 14),
      t('log.refreshNow'),
    ),
    () => (live.val ? refreshControl() : null),
  );
}

/** @returns {void} */
function subscribeHeartbeat() {
  if (heartbeat) return;
  heartbeat = true;

  document.addEventListener('mana:refresh', () => {
    if (live.val && route.val === '/logs' && !document.hidden) {
      void loadSystemLog();
    }
  });
}

/**
 * @param {number} epoch
 * @returns {string}
 */
function formatLogTime(epoch) {
  const date = new Date(epoch);
  const now = new Date();
  const pad = (/** @type {number} */ value) => String(value).padStart(2, '0');
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;

  if (date.toDateString() === now.toDateString()) return time;

  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${time}`;
}

/**
 * @param {number} epoch
 * @returns {string}
 */
function formatClock(epoch) {
  try {
    return new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' }).format(
      new Date(epoch),
    );
  } catch {
    return new Date(epoch).toISOString();
  }
}

/**
 * @returns {import('../lib/system-log.js').LogEntry[]}
 */
function filteredEntries() {
  const query = search.val.trim().toLowerCase();
  const severity = severityFilter.val;

  return logEntries.val
    .filter((entry) => severity === 'all' || entry.severity === severity)
    .filter(
      (entry) =>
        !query ||
        entry.msg.toLowerCase().includes(query) ||
        entry.facility.toLowerCase().includes(query) ||
        entry.severity.includes(query),
    );
}

/**
 * @param {import('../lib/system-log.js').LogEntry} entry
 * @returns {HTMLElement}
 */
function logRow(entry) {
  return div(
    { class: 'log-row' },
    span({ class: 'log-time mono' }, formatLogTime(entry.time)),
    span(
      { class: `log-sev sev-${entry.severity}` },
      t(`log.severity.${entry.severity}`),
    ),
    span({ class: 'log-fac mono' }, entry.facility),
    span({ class: 'log-msg' }, entry.msg),
  );
}

/** @returns {HTMLElement} */
function pageContent() {
  return div(
    () =>
      logError.val
        ? div(
            { class: 'alert', role: 'alert' },
            icon('alert', 16),
            span(t('log.error', { error: logError.val })),
            button(
              { class: 'btn small', type: 'button', onclick: () => loadSystemLog() },
              t('common.retry'),
            ),
          )
        : null,
    section(
      { class: 'panel log-panel' },
      div(
        { class: 'panel-h' },
        h2(t('log.title')),
        span(
          { class: 'sub' },
          () => t('log.lines', { count: logEntries.val.length }),
        ),
      ),
      div(
        { class: 'log-toolbar' },
        div(
          { class: 'log-search' },
          input({
            type: 'search',
            placeholder: t('log.search'),
            'aria-label': t('log.search'),
            value: search,
            oninput: (/** @type {Event} */ event) => {
              if (event.target instanceof HTMLInputElement) {
                forceScroll = true;
                search.val = event.target.value;
              }
            },
          }),
        ),
        div(
          { class: 'log-filter' },
          span(t('log.severity')),
          select(
            {
              'aria-label': t('log.severity'),
              onchange: (/** @type {Event} */ event) => {
                if (event.target instanceof HTMLSelectElement) {
                  forceScroll = true;
                  severityFilter.val = event.target.value;
                }
              },
            },
            option({ value: 'all', selected: severityFilter.val === 'all' }, t('log.all')),
            SEVERITIES.map((severity) =>
              option(
                { value: severity, selected: severityFilter.val === severity },
                t(`log.severity.${severity}`),
              ),
            ),
          ),
        ),
        span({ class: 'log-newest' }, t('log.newestBottom')),
      ),
      div(
        { class: 'log-meta' },
        span(() =>
          t('log.showing', {
            shown: filteredEntries().length,
            total: logEntries.val.length,
          }),
        ),
        span(() =>
          logUpdatedAt.val
            ? t('log.updated', { time: formatClock(logUpdatedAt.val) })
            : '',
        ),
      ),
      () => {
        const entries = filteredEntries();

        if (!entries.length) {
          return div(
            { class: 'log-empty' },
            logLoading.val && !logLoaded.val
              ? div({ class: 'spinner' })
              : p(logLoaded.val ? t('log.empty') : t('common.loading')),
          );
        }

        const previous = /** @type {HTMLElement | null} */ (
          document.querySelector('.log-view')
        );
        const stick =
          forceScroll ||
          !previous ||
          previous.scrollHeight - previous.scrollTop - previous.clientHeight < 32;
        const previousTop = previous?.scrollTop ?? 0;
        const view = div({ class: 'log-view' }, entries.map(logRow));

        requestAnimationFrame(() => {
          if (view.isConnected) {
            view.scrollTop = stick ? view.scrollHeight : previousTop;
          }
        });

        forceScroll = false;
        return view;
      },
    ),
  );
}

/** @returns {HTMLElement} */
export function systemLogPage() {
  subscribeHeartbeat();
  void loadSystemLog();

  return div(
    { 'data-page': 'logs' },
    pageHeader({
      breadcrumb: t('nav.status'),
      title: () => t('log.title'),
      sub: () => t('log.subtitle'),
      tools: () => logTools(),
    }),
    () => pageContent(),
  );
}
