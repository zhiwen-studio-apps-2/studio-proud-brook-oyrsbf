// UI-layer formatters. Every numeric formatter guards with typeof v === 'number' && isFinite(v).

/**
 * @param {unknown} v Minutes
 * @returns {string}
 */
export function formatDuration(v) {
  if (!(typeof v === 'number' && isFinite(v))) return '—';
  const total = Math.max(0, Math.round(v));
  if (total < 1) return '<1m';
  if (total < 60) return `${total}m`;
  if (total < 1440) {
    const h = Math.floor(total / 60);
    const m = total % 60;
    return m === 0 ? `${h}h` : `${h}h ${m}m`;
  }
  const d = Math.floor(total / 1440);
  const h = Math.floor((total % 1440) / 60);
  return h === 0 ? `${d}d` : `${d}d ${h}h`;
}

/**
 * @param {unknown} v Hour of day 0-23
 * @returns {string}
 */
export function formatHour(v) {
  if (!(typeof v === 'number' && isFinite(v))) return '';
  return `${String(Math.floor(v)).padStart(2, '0')}:00`;
}

/**
 * @param {unknown} v Percentage value
 * @returns {string} CSS percentage
 */
export function formatPercent(v) {
  if (!(typeof v === 'number' && isFinite(v))) return '0%';
  return `${v.toFixed(3)}%`;
}

/**
 * @param {Date} date
 * @returns {string} e.g. "16:02 GMT"
 */
export function formatClockWithZone(date) {
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZoneName: 'short',
    }).format(date);
  } catch {
    return '';
  }
}
