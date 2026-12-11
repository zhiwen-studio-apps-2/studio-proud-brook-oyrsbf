// FDC3 support: listen for instrument context and highlight the instrument's home exchange.
// Incoming strings are untrusted: they are only used as lookup keys or rendered via textContent.

/**
 * @typedef {Object} ExchangeMatch
 * @property {string} exchangeId
 * @property {string} label Sanitised display label for the instrument
 */

const BBG_SUFFIX = {
  US: 'NYSE', UN: 'NYSE', UW: 'NYSE', UQ: 'NYSE', UA: 'NYSE', CT: 'TSX', CN: 'TSX', BZ: 'B3',
  LN: 'LSE', FP: 'PAR', GR: 'XETRA', GY: 'XETRA', SW: 'SIX', SJ: 'JSE', AB: 'TASI', IN: 'NSE',
  SP: 'SGX', HK: 'HKEX', CH: 'SSE', JT: 'TSE', JP: 'TSE', KS: 'KRX', KP: 'KRX', AU: 'ASX', NZ: 'NZX',
};

const TICKER_SUFFIX = {
  L: 'LSE', PA: 'PAR', DE: 'XETRA', SW: 'SIX', HK: 'HKEX', T: 'TSE', AX: 'ASX', TO: 'TSX',
  SS: 'SSE', SZ: 'SSE', KS: 'KRX', NS: 'NSE', SI: 'SGX', JO: 'JSE', SA: 'B3', NZ: 'NZX', SR: 'TASI',
};

const ISIN_PREFIX = {
  US: 'NYSE', CA: 'TSX', BR: 'B3', GB: 'LSE', FR: 'PAR', DE: 'XETRA', CH: 'SIX', ZA: 'JSE',
  SA: 'TASI', IN: 'NSE', SG: 'SGX', HK: 'HKEX', CN: 'SSE', JP: 'TSE', KR: 'KRX', AU: 'ASX', NZ: 'NZX',
};

/**
 * @param {unknown} v
 * @returns {string}
 */
function safeText(v) {
  if (typeof v !== 'string') return '';
  const s = v.trim().slice(0, 40);
  return /^[\w.\-\/ &]+$/.test(s) ? s : '';
}

/**
 * @param {any} context FDC3 instrument context
 * @returns {ExchangeMatch | null}
 */
export function resolveExchange(context) {
  if (!context || typeof context !== 'object') return null;
  const id = context.id && typeof context.id === 'object' ? context.id : {};
  const ticker = safeText(id.ticker);
  const bbg = safeText(id.BBG);
  const isin = safeText(id.ISIN);
  const label = ticker || safeText(context.name) || bbg || isin;
  if (!label) return null;

  if (bbg) {
    const parts = bbg.split(' ');
    const code = (parts[1] || '').toUpperCase();
    if (BBG_SUFFIX[code]) return { exchangeId: BBG_SUFFIX[code], label };
  }
  if (ticker.includes('.')) {
    const suffix = ticker.split('.').pop().toUpperCase();
    if (TICKER_SUFFIX[suffix]) return { exchangeId: TICKER_SUFFIX[suffix], label };
  }
  if (isin.length >= 2) {
    const prefix = isin.slice(0, 2).toUpperCase();
    if (ISIN_PREFIX[prefix]) return { exchangeId: ISIN_PREFIX[prefix], label };
  }
  if (ticker && !ticker.includes('.')) return { exchangeId: 'NYSE', label };
  return null;
}

/**
 * Registers FDC3 listeners at init time. Never broadcasts (this widget only reacts).
 * @param {(match: ExchangeMatch) => void} onMatch
 */
export function initFdc3(onMatch) {
  if (typeof window.fdc3 === 'undefined') return;

  const handle = (context) => {
    try {
      const match = resolveExchange(context);
      if (match) onMatch(match);
    } catch {
      // inner catch: callback errors must never break the widget
    }
  };

  try {
    Promise.resolve(window.fdc3.addContextListener('fdc3.instrument', handle)).catch(() => {});
  } catch {
    // registration failed; widget stays usable without interop
  }
  try {
    Promise.resolve(window.fdc3.addIntentListener('ViewChart', handle)).catch(() => {});
  } catch {
    // registration failed; widget stays usable without interop
  }
}
