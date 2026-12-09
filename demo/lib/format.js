// @ts-check

import { t } from './i18n.js';

/**
 * @param {number} totalSeconds
 * @returns {string}
 */
export function formatUptime(totalSeconds) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

/**
 * Relative last-seen label for a WireGuard handshake timestamp in seconds.
 *
 * @param {number | undefined} handshake
 * @returns {string}
 */
export function formatLastSeen(handshake) {
  const seconds = Number(handshake ?? 0);
  if (!seconds) return t('wg.never');

  const ago = Math.max(0, Math.floor(Date.now() / 1000 - seconds));
  if (ago < 60) return t('wg.secondsAgo', { n: ago });
  if (ago < 3600) return t('wg.minutesAgo', { n: Math.floor(ago / 60) });
  if (ago < 86400) return t('wg.hoursAgo', { n: Math.floor(ago / 3600) });
  return t('wg.overADay');
}

/**
 * Remaining DHCP lease time.
 *
 * @param {number | undefined} expires
 * @returns {string}
 */
export function formatLeaseRemaining(expires) {
  const at = Number(expires ?? 0);
  if (!at) return t('dashboard.noExpiry');

  const remaining = Math.max(0, Math.floor(at - Date.now() / 1000));
  if (remaining <= 0) return t('dashboard.expired');

  return formatUptime(remaining);
}

/**
 * @param {number | undefined} bytes
 * @returns {string}
 */
export function formatBytes(bytes) {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '0 B';

  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** index;
  const digits = index === 0 || value >= 10 ? 0 : 1;

  return `${value.toFixed(digits)} ${units[index]}`;
}

/**
 * Bytes per second as a compact transfer rate.
 *
 * @param {number | undefined} bytesPerSecond
 * @returns {string}
 */
export function formatRate(bytesPerSecond) {
  if (!bytesPerSecond || !Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) {
    return '0 B/s';
  }

  return `${formatBytes(bytesPerSecond)}/s`;
}

/**
 * @param {number} part
 * @param {number} total
 * @returns {number}
 */
export function percent(part, total) {
  if (!total) return 0;
  return Math.min(100, Math.max(0, Math.round((part / total) * 100)));
}

/**
 * @param {number} part
 * @param {number} total
 * @returns {string}
 */
export function formatPercent(part, total) {
  return `${percent(part, total)}%`;
}
