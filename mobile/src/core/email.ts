/**
 * Turns a Gmail API message into plain text for the offer parser.
 * Pure logic (no network, no Expo imports) so it can be unit-tested.
 */
export interface GmailPart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailPart[];
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Gmail uses URL-safe base64. Decoded as UTF-8; Hermes lacks atob/Buffer, so by hand. */
export function decodeBase64Url(data: string): string {
  const s = data.replace(/-/g, '+').replace(/_/g, '/');
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const ch of s) {
    const v = B64.indexOf(ch);
    if (v < 0) continue; // padding / whitespace
    buffer = (buffer << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
    }
  }
  // UTF-8 → string
  let out = '';
  for (let i = 0; i < bytes.length; ) {
    const b = bytes[i];
    let cp: number;
    let extra: number;
    if (b < 0x80) [cp, extra] = [b, 0];
    else if (b >= 0xf0) [cp, extra] = [b & 0x07, 3];
    else if (b >= 0xe0) [cp, extra] = [b & 0x0f, 2];
    else if (b >= 0xc0) [cp, extra] = [b & 0x1f, 1];
    else [cp, extra] = [0xfffd, 0]; // stray continuation byte
    i++;
    for (let j = 0; j < extra && i < bytes.length; j++, i++) cp = (cp << 6) | (bytes[i] & 0x3f);
    out += String.fromCodePoint(cp <= 0x10ffff ? cp : 0xfffd);
  }
  return out;
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rupee: '₹',
  '#8377': '₹',
};

function decodeEntities(s: string): string {
  return s.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+|#\d+);/g, (whole, name: string) => {
    if (ENTITIES[name.toLowerCase()]) return ENTITIES[name.toLowerCase()];
    if (name[0] === '#') {
      const code = name[1]?.toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return whole;
  });
}

/** Very small HTML→text: enough for promotional emails, whose text the parser only scans. */
export function htmlToText(html: string): string {
  const text = html
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(br|\/p|\/div|\/tr|\/li|\/h[1-6]|\/td)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return decodeEntities(text)
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

function collect(part: GmailPart, into: { plain: string[]; html: string[] }): void {
  const data = part.body?.data;
  if (data) {
    if (part.mimeType?.startsWith('text/plain')) into.plain.push(decodeBase64Url(data));
    else if (part.mimeType?.startsWith('text/html')) into.html.push(decodeBase64Url(data));
  }
  for (const p of part.parts ?? []) collect(p, into);
}

/** Plain-text body of a Gmail `format=full` message; prefers text/plain over HTML. */
export function extractEmailText(payload: GmailPart | undefined): string {
  if (!payload) return '';
  const found = { plain: [] as string[], html: [] as string[] };
  collect(payload, found);
  const text = found.plain.length ? found.plain.join('\n').trim() : htmlToText(found.html.join('\n'));
  return text.slice(0, 4000);
}

/** Search for promotional mail: everything since the last import, or 90 days on the first one. */
export function gmailQuery(sinceMs: number | null): string {
  return sinceMs != null && sinceMs > 0
    ? `category:promotions after:${Math.floor(sinceMs / 1000)}`
    : 'category:promotions newer_than:90d';
}
