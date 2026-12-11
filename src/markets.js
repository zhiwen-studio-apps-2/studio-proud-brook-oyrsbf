// Pure schedule logic. Returns raw numbers only; all formatting lives in the UI layer.

/**
 * @typedef {Object} Exchange
 * @property {string} id        Stable key
 * @property {string} code      Short display code
 * @property {string} name      Full exchange name
 * @property {string} city      City
 * @property {string} tz        IANA time zone
 * @property {number[]} days    Trading weekdays, 0 = Sunday .. 6 = Saturday
 * @property {Array<[number, number]>} sessions Local sessions as [startMin, endMin] from local midnight
 */

/**
 * @typedef {Object} Segment
 * @property {number} startMin Minutes relative to now, clipped to the display window
 * @property {number} endMin   Minutes relative to now, clipped to the display window
 * @property {boolean} live    True when this segment contains "now"
 */

/**
 * @typedef {'open'|'break'|'closed'} MarketStatus
 * @typedef {'open'|'close'|'break'} NextEvent
 */

/**
 * @typedef {Object} ExchangeStatus
 * @property {Exchange} exchange
 * @property {MarketStatus} status
 * @property {number} minutesToChange Minutes until the next open/close/break (Infinity if unknown)
 * @property {NextEvent} nextEvent
 * @property {Segment[]} segments Sessions inside the display window
 */

/**
 * @typedef {Object} Snapshot
 * @property {ExchangeStatus[]} statuses
 * @property {number} openCount
 * @property {number} total
 * @property {{ exchange: Exchange, minutes: number, event: NextEvent } | null} next
 */

/**
 * @typedef {Object} AxisTick
 * @property {number} rel  Minutes relative to now
 * @property {number} hour Local hour of day (0-23)
 */

export const WINDOW_HALF_MIN = 720;

const t = (h, m = 0) => h * 60 + m;
const MON_FRI = [1, 2, 3, 4, 5];

/** @type {Exchange[]} */
export const EXCHANGES = [
  { id: 'NYSE', code: 'NYSE', name: 'NYSE / Nasdaq', city: 'New York', tz: 'America/New_York', days: MON_FRI, sessions: [[t(9, 30), t(16)]] },
  { id: 'TSX', code: 'TSX', name: 'Toronto Stock Exchange', city: 'Toronto', tz: 'America/Toronto', days: MON_FRI, sessions: [[t(9, 30), t(16)]] },
  { id: 'B3', code: 'B3', name: 'B3', city: 'São Paulo', tz: 'America/Sao_Paulo', days: MON_FRI, sessions: [[t(10), t(17)]] },
  { id: 'LSE', code: 'LSE', name: 'London Stock Exchange', city: 'London', tz: 'Europe/London', days: MON_FRI, sessions: [[t(8), t(16, 30)]] },
  { id: 'PAR', code: 'PAR', name: 'Euronext Paris', city: 'Paris', tz: 'Europe/Paris', days: MON_FRI, sessions: [[t(9), t(17, 30)]] },
  { id: 'XETRA', code: 'XETRA', name: 'Deutsche Börse Xetra', city: 'Frankfurt', tz: 'Europe/Berlin', days: MON_FRI, sessions: [[t(9), t(17, 30)]] },
  { id: 'SIX', code: 'SIX', name: 'SIX Swiss Exchange', city: 'Zurich', tz: 'Europe/Zurich', days: MON_FRI, sessions: [[t(9), t(17, 30)]] },
  { id: 'JSE', code: 'JSE', name: 'Johannesburg Stock Exchange', city: 'Johannesburg', tz: 'Africa/Johannesburg', days: MON_FRI, sessions: [[t(9), t(17)]] },
  { id: 'TASI', code: 'TASI', name: 'Saudi Exchange (Tadawul)', city: 'Riyadh', tz: 'Asia/Riyadh', days: [0, 1, 2, 3, 4], sessions: [[t(10), t(15)]] },
  { id: 'NSE', code: 'NSE', name: 'National Stock Exchange of India', city: 'Mumbai', tz: 'Asia/Kolkata', days: MON_FRI, sessions: [[t(9, 15), t(15, 30)]] },
  { id: 'SGX', code: 'SGX', name: 'Singapore Exchange', city: 'Singapore', tz: 'Asia/Singapore', days: MON_FRI, sessions: [[t(9), t(17)]] },
  { id: 'HKEX', code: 'HKEX', name: 'Hong Kong Exchanges', city: 'Hong Kong', tz: 'Asia/Hong_Kong', days: MON_FRI, sessions: [[t(9, 30), t(12)], [t(13), t(16)]] },
  { id: 'SSE', code: 'SSE', name: 'Shanghai Stock Exchange', city: 'Shanghai', tz: 'Asia/Shanghai', days: MON_FRI, sessions: [[t(9, 30), t(11, 30)], [t(13), t(15)]] },
  { id: 'TSE', code: 'TSE', name: 'Tokyo Stock Exchange', city: 'Tokyo', tz: 'Asia/Tokyo', days: MON_FRI, sessions: [[t(9), t(11, 30)], [t(12, 30), t(15, 30)]] },
  { id: 'KRX', code: 'KRX', name: 'Korea Exchange', city: 'Seoul', tz: 'Asia/Seoul', days: MON_FRI, sessions: [[t(9), t(15, 30)]] },
  { id: 'ASX', code: 'ASX', name: 'Australian Securities Exchange', city: 'Sydney', tz: 'Australia/Sydney', days: MON_FRI, sessions: [[t(10), t(16)]] },
  { id: 'NZX', code: 'NZX', name: 'New Zealand Exchange', city: 'Auckland', tz: 'Pacific/Auckland', days: MON_FRI, sessions: [[t(10), t(16, 45)]] },
];

const WEEKDAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
/** @type {Map<string, Intl.DateTimeFormat>} */
const formatters = new Map();

/**
 * Local wall-clock minutes-of-day and weekday for a time zone.
 * @param {string} tz
 * @param {Date} date
 * @returns {{ minutes: number, weekday: number }}
 */
function localParts(tz, date) {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    formatters.set(tz, f);
  }
  let hour = 0;
  let minute = 0;
  let weekday = 0;
  for (const p of f.formatToParts(date)) {
    if (p.type === 'hour') hour = Number(p.value) % 24;
    else if (p.type === 'minute') minute = Number(p.value);
    else if (p.type === 'weekday') weekday = WEEKDAYS[p.value] ?? 0;
  }
  return { minutes: hour * 60 + minute, weekday };
}

/**
 * @param {Exchange} ex
 * @param {Date} now
 * @returns {ExchangeStatus}
 */
export function getExchangeStatus(ex, now) {
  const { minutes: localMin, weekday } = localParts(ex.tz, now);

  /** @type {Array<{ start: number, end: number, idx: number }>} */
  const segs = [];
  for (let d = -1; d <= 8; d += 1) {
    const wd = (((weekday + d) % 7) + 7) % 7;
    if (!ex.days.includes(wd)) continue;
    const base = d * 1440 - localMin;
    ex.sessions.forEach(([s, e], idx) => segs.push({ start: base + s, end: base + e, idx }));
  }

  const live = segs.find((s) => s.start <= 0 && s.end > 0);
  const first = ex.sessions[0][0];
  const lastEnd = ex.sessions[ex.sessions.length - 1][1];
  const tradingToday = ex.days.includes(weekday);

  /** @type {MarketStatus} */
  let status = 'closed';
  if (live) status = 'open';
  else if (tradingToday && localMin >= first && localMin < lastEnd) status = 'break';

  /** @type {NextEvent} */
  let nextEvent = 'open';
  let minutesToChange = Infinity;
  if (live) {
    minutesToChange = live.end;
    nextEvent = live.idx < ex.sessions.length - 1 ? 'break' : 'close';
  } else {
    const upcoming = segs.find((s) => s.start > 0);
    if (upcoming) minutesToChange = upcoming.start;
  }

  /** @type {Segment[]} */
  const segments = [];
  for (const s of segs) {
    const startMin = Math.max(s.start, -WINDOW_HALF_MIN);
    const endMin = Math.min(s.end, WINDOW_HALF_MIN);
    if (endMin > startMin) segments.push({ startMin, endMin, live: s === live });
  }

  return { exchange: ex, status, minutesToChange, nextEvent, segments };
}

/**
 * @param {Date} now
 * @returns {Snapshot}
 */
export function getSnapshot(now) {
  const statuses = EXCHANGES.map((ex) => getExchangeStatus(ex, now));
  let openCount = 0;
  /** @type {Snapshot['next']} */
  let next = null;
  for (const s of statuses) {
    if (s.status === 'open') openCount += 1;
    if (Number.isFinite(s.minutesToChange) && (!next || s.minutesToChange < next.minutes)) {
      next = { exchange: s.exchange, minutes: s.minutesToChange, event: s.nextEvent };
    }
  }
  return { statuses, openCount, total: statuses.length, next };
}

/**
 * Axis tick marks every 6 hours of the viewer's local clock.
 * @param {Date} now
 * @returns {AxisTick[]}
 */
export function getAxisTicks(now) {
  const localMin = now.getHours() * 60 + now.getMinutes();
  const ticks = [];
  let rel = -(localMin % 360);
  if (rel - 360 >= -WINDOW_HALF_MIN) rel -= 360;
  for (; rel <= WINDOW_HALF_MIN; rel += 360) {
    if (rel < -WINDOW_HALF_MIN) continue;
    const hour = ((Math.round((localMin + rel) / 60) % 24) + 24) % 24;
    ticks.push({ rel, hour });
  }
  return ticks;
}
