import './styles.css';
import { getSnapshot, getAxisTicks, WINDOW_HALF_MIN, EXCHANGES } from './markets.js';
import { formatDuration, formatHour, formatPercent, formatClockWithZone } from './format.js';
import { initFdc3 } from './fdc3.js';

/** @typedef {import('./markets.js').ExchangeStatus} ExchangeStatus */
/** @typedef {{ el: HTMLLIElement, track: HTMLDivElement, stat: HTMLSpanElement, sr: HTMLSpanElement }} RowRefs */

const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

const panels = {
  loading: $('state-loading'),
  empty: $('state-empty'),
  error: $('state-error'),
  data: $('state-data'),
};

const els = {
  clock: $('clock'),
  stale: $('stale'),
  openNum: $('open-num'),
  openTotal: $('open-total'),
  next: $('next'),
  focusPill: $('focus-pill'),
  chips: $('chips'),
  axis: $('axis'),
  rows: $('rows'),
  timeline: $('timeline'),
  widget: $('widget'),
};

const STATUS_RANK = { open: 0, break: 1, closed: 2 };
const STATUS_LABEL = { open: 'Open', break: 'On break', closed: 'Closed' };
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** @type {Map<string, RowRefs>} */
const rowMap = new Map();
let hasRenderedOnce = false;
let focusState = /** @type {{ exchangeId: string, label: string } | null} */ (null);
let countRaf = 0;

function showState(state) {
  Object.entries(panels).forEach(([key, el]) => {
    el.classList.toggle('is-visible', key === state);
  });
}

/** @param {number} minutes @param {ExchangeStatus} st */
function statusText(st) {
  const d = formatDuration(st.minutesToChange);
  if (st.status === 'open') return st.nextEvent === 'break' ? `Break in ${d}` : `Closes in ${d}`;
  if (st.status === 'break') return `Reopens in ${d}`;
  return `Opens in ${d}`;
}

function eventVerb(event) {
  if (event === 'open') return 'opens';
  if (event === 'break') return 'breaks';
  return 'closes';
}

function createRow(ex) {
  const el = document.createElement('li');
  el.className = 'row grid';
  el.dataset.id = ex.id;

  const lbl = document.createElement('div');
  lbl.className = 'c-lbl lbl';
  const dot = document.createElement('span');
  dot.className = 'dot';
  dot.setAttribute('aria-hidden', 'true');
  const code = document.createElement('span');
  code.className = 'code';
  code.textContent = ex.code;
  const city = document.createElement('span');
  city.className = 'city';
  city.textContent = ex.city;
  const sr = document.createElement('span');
  sr.className = 'sr';
  lbl.append(dot, code, city, sr);

  const track = document.createElement('div');
  track.className = 'track';
  track.setAttribute('aria-hidden', 'true');

  const stat = document.createElement('span');
  stat.className = 'c-stat stat';

  el.append(lbl, track, stat);
  return { el, track, stat, sr };
}

function updateRow(refs, st) {
  refs.el.dataset.status = st.status;
  refs.el.classList.toggle('is-focused', focusState?.exchangeId === st.exchange.id);
  refs.stat.textContent = statusText(st);
  refs.sr.textContent = `, ${STATUS_LABEL[st.status]}, ${statusText(st)}`;

  const segs = st.segments.map((seg) => {
    const s = document.createElement('div');
    s.className = seg.live ? 'seg is-live' : 'seg';
    s.style.left = formatPercent(((seg.startMin + WINDOW_HALF_MIN) / (WINDOW_HALF_MIN * 2)) * 100);
    s.style.width = formatPercent(((seg.endMin - seg.startMin) / (WINDOW_HALF_MIN * 2)) * 100);
    return s;
  });
  refs.track.replaceChildren(...segs);
}

function renderAxis(now) {
  const ticks = getAxisTicks(now);
  const children = [];
  for (const tick of ticks) {
    const pct = ((tick.rel + WINDOW_HALF_MIN) / (WINDOW_HALF_MIN * 2)) * 100;
    if (pct < 7 || pct > 93 || Math.abs(pct - 50) < 9) continue;
    const s = document.createElement('span');
    s.className = 'tick';
    s.style.left = formatPercent(pct);
    s.textContent = formatHour(tick.hour);
    children.push(s);
  }
  const nowLbl = document.createElement('span');
  nowLbl.className = 'tick tick-now';
  nowLbl.style.left = '50%';
  nowLbl.textContent = 'now';
  children.push(nowLbl);
  els.axis.replaceChildren(...children);

  // Grid line offset: first 6h tick position inside the track, as a percentage.
  const first = ticks.find((tk) => tk.rel >= -WINDOW_HALF_MIN);
  const off = first ? ((first.rel + WINDOW_HALF_MIN) / (WINDOW_HALF_MIN * 2)) * 100 : 0;
  els.timeline.style.setProperty('--tick-off', formatPercent(off));
}

function renderChips(sorted, snap) {
  const items = [];
  for (const st of sorted) {
    if (st.status === 'closed') continue;
    const li = document.createElement('li');
    li.className = 'chip';
    li.dataset.status = st.status;
    if (focusState?.exchangeId === st.exchange.id) li.classList.add('is-focused');
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.setAttribute('aria-hidden', 'true');
    const txt = document.createElement('span');
    txt.textContent = st.exchange.code;
    const sr = document.createElement('span');
    sr.className = 'sr';
    sr.textContent = `, ${STATUS_LABEL[st.status]}`;
    li.append(dot, txt, sr);
    items.push(li);
  }
  const closed = snap.total - items.length;
  const rest = document.createElement('li');
  rest.className = 'chip chip-muted';
  rest.textContent = items.length === 0 ? 'All markets closed' : `${closed} closed`;
  if (items.length === 0 || closed > 0) items.push(rest);
  els.chips.replaceChildren(...items);
}

function setOpenCount(target, total, animate) {
  els.openTotal.textContent = String(total);
  cancelAnimationFrame(countRaf);
  if (!animate || reducedMotion || target === 0) {
    els.openNum.textContent = String(target);
    return;
  }
  const start = performance.now();
  const dur = 600;
  const step = (ts) => {
    const p = Math.min(1, (ts - start) / dur);
    const eased = 1 - Math.pow(1 - p, 3);
    els.openNum.textContent = String(Math.round(target * eased));
    if (p < 1) countRaf = requestAnimationFrame(step);
  };
  countRaf = requestAnimationFrame(step);
}

function renderFocusPill() {
  if (!focusState) {
    els.focusPill.hidden = true;
    return;
  }
  const ex = EXCHANGES.find((e) => e.id === focusState.exchangeId);
  if (!ex) {
    els.focusPill.hidden = true;
    return;
  }
  els.focusPill.textContent = `${focusState.label} · ${ex.code}`;
  els.focusPill.hidden = false;
}

function render() {
  const now = new Date();
  const snap = getSnapshot(now);
  if (!snap.statuses.length) {
    showState('empty');
    return;
  }

  const sorted = [...snap.statuses].sort(
    (a, b) =>
      STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
      a.minutesToChange - b.minutesToChange ||
      a.exchange.code.localeCompare(b.exchange.code),
  );

  els.clock.textContent = formatClockWithZone(now);
  setOpenCount(snap.openCount, snap.total, !hasRenderedOnce);
  els.next.textContent = snap.next
    ? `Next: ${snap.next.exchange.code} ${eventVerb(snap.next.event)} in ${formatDuration(snap.next.minutes)}`
    : '';
  renderFocusPill();
  renderAxis(now);

  const ordered = [];
  for (const st of sorted) {
    let refs = rowMap.get(st.exchange.id);
    if (!refs) {
      refs = createRow(st.exchange);
      rowMap.set(st.exchange.id, refs);
    }
    updateRow(refs, st);
    ordered.push(refs.el);
  }
  els.rows.append(...ordered);
  renderChips(sorted, snap);

  showState('data');
  els.stale.hidden = true;
  hasRenderedOnce = true;
}

function scrollFocusedIntoView() {
  if (!focusState) return;
  const refs = rowMap.get(focusState.exchangeId);
  if (refs) els.rows.scrollTop = Math.max(0, refs.el.offsetTop - 4);
}

function safeRender() {
  try {
    render();
  } catch {
    if (hasRenderedOnce) els.stale.hidden = false;
    else showState('error');
  }
}

function retry() {
  showState('loading');
  requestAnimationFrame(() => requestAnimationFrame(safeRender));
}

function onFocusMatch(match) {
  if (focusState && focusState.exchangeId === match.exchangeId && focusState.label === match.label) return;
  focusState = match;
  safeRender();
  scrollFocusedIntoView();
}

// Ambient cursor glow (standard+ only; the CSS hides it in compact tiles).
els.widget.addEventListener('pointermove', (e) => {
  const r = els.widget.getBoundingClientRect();
  els.widget.style.setProperty('--mx', `${(e.clientX - r.left).toFixed(0)}px`);
  els.widget.style.setProperty('--my', `${(e.clientY - r.top).toFixed(0)}px`);
});

$('empty-retry').addEventListener('click', retry);
$('error-retry').addEventListener('click', retry);

// Theme: colours come from CSS variables; re-render on OS or platform theme changes.
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', safeRender);
new MutationObserver(safeRender).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ['data-theme'],
});

// Register FDC3 listeners immediately, before any other work.
initFdc3(onFocusMatch);

showState('loading');
requestAnimationFrame(() => requestAnimationFrame(safeRender));
setInterval(safeRender, 30000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') safeRender();
});
