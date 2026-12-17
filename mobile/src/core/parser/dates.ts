/**
 * Extracts an offer's expiry from Indian promo text, e.g.
 *   "valid till 31st Dec", "expires on 31/12/26", "offer ends tonight", "valid for 3 days".
 * Dates are read day-first, as written in India. Returns end-of-day epoch ms in local time.
 */

const MONTHS: Record<string, number> = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3, may: 4,
  jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7, sep: 8, sept: 8, september: 8,
  oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
};

const MONTH_NAMES = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|');

/** Phrases after which a date means "offer ends". */
const CONTEXT =
  /\b(?:valid\s*(?:till|until|upto|up\s*to|through|thru|on\s+or\s+before|before|by)|expires?\s*(?:on|by)?|expiry(?:\s*date)?\s*[:\-]?|ends?\s*(?:on|by)?|ending\s*(?:on)?|last\s*date\s*[:\-]?|till|until|upto|before|by)\s*[:\-]?\s*/gi;

const DAY_MS = 24 * 60 * 60 * 1000;

function endOfDay(y: number, m: number, d: number): number | null {
  const date = new Date(y, m, d, 23, 59, 59, 999);
  if (date.getFullYear() !== y || date.getMonth() !== m || date.getDate() !== d) return null; // e.g. 31 Feb
  return date.getTime();
}

function normalizeYear(y: string | undefined, receivedAt: number, m: number, d: number): number {
  if (y) {
    const n = parseInt(y, 10);
    return n < 100 ? 2000 + n : n;
  }
  // No year: assume the current year unless that puts the date well in the past.
  const now = new Date(receivedAt);
  const candidate = new Date(now.getFullYear(), m, d).getTime();
  return candidate < receivedAt - 60 * DAY_MS ? now.getFullYear() + 1 : now.getFullYear();
}

/** Tries to read a date at the very start of `s`. */
function parseDateAtStart(s: string, receivedAt: number): number | null {
  let m: RegExpMatchArray | null;

  // 2026-12-31
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})\b/))) {
    return endOfDay(+m[1], +m[2] - 1, +m[3]);
  }
  // 31/12/2026, 31-12-26, 31.12.2026, 31/12
  if ((m = s.match(/^(\d{1,2})[/.\-](\d{1,2})(?:[/.\-](\d{2,4}))?\b/))) {
    const d = +m[1];
    const mo = +m[2] - 1;
    if (mo < 0 || mo > 11) return null;
    return endOfDay(normalizeYear(m[3], receivedAt, mo, d), mo, d);
  }
  // 31st Dec'26, 31 December 2026, 31-Dec-2026, 31 Dec
  const dayFirst = new RegExp(`^(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*of)?[\\s\\-]*(${MONTH_NAMES})\\b[\\s,'’\\-]*(\\d{4}|\\d{2}(?!\\d))?`, 'i');
  if ((m = s.match(dayFirst))) {
    const mo = MONTHS[m[2].toLowerCase()];
    const d = +m[1];
    return endOfDay(normalizeYear(m[3], receivedAt, mo, d), mo, d);
  }
  // Dec 31, 2026 / December 31st
  const monthFirst = new RegExp(`^(${MONTH_NAMES})\\b[\\s\\-]*(\\d{1,2})(?:st|nd|rd|th)?\\b[\\s,'’\\-]*(\\d{4})?`, 'i');
  if ((m = s.match(monthFirst))) {
    const mo = MONTHS[m[1].toLowerCase()];
    const d = +m[2];
    return endOfDay(normalizeYear(m[3], receivedAt, mo, d), mo, d);
  }
  return null;
}

function parseRelative(text: string, receivedAt: number): number | null {
  const base = new Date(receivedAt);
  const eod = (offsetDays: number) =>
    new Date(base.getFullYear(), base.getMonth(), base.getDate() + offsetDays, 23, 59, 59, 999).getTime();

  if (/\b(?:today\s+only|ends?\s+(?:today|tonight)|ending\s+(?:today|tonight)|valid\s+(?:only\s+)?today|till\s+(?:midnight|tonight)|last\s+day\s+today)\b/i.test(text)) {
    return eod(0);
  }
  if (/\b(?:ends?|ending|valid\s+till|till)\s+tomorrow\b/i.test(text)) return eod(1);

  let m = text.match(/\b(?:valid\s+(?:for|only\s+for)|for\s+the\s+next|next|within|in)\s+(\d{1,3})\s+days?\b/i);
  if (m) return eod(+m[1]);

  m = text.match(/\b(?:valid\s+(?:for|only\s+for)|for\s+the\s+next|next|within|in|only)\s+(\d{1,3})\s*(?:hours?|hrs?)\b/i);
  if (m) return receivedAt + +m[1] * 60 * 60 * 1000;

  return null;
}

export function parseExpiry(text: string, receivedAt: number = Date.now()): number | null {
  CONTEXT.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = CONTEXT.exec(text)) !== null) {
    const after = text.slice(match.index + match[0].length, match.index + match[0].length + 40);
    const parsed = parseDateAtStart(after, receivedAt);
    if (parsed != null) return parsed;
    if (match[0].length === 0) CONTEXT.lastIndex++;
  }
  return parseRelative(text, receivedAt);
}
