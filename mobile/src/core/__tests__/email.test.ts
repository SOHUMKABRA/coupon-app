import { decodeBase64Url, extractEmailText, gmailQuery, htmlToText, type GmailPart } from '@/core/email';

/** Tiny UTF-8 + URL-safe base64 encoder for fixtures (Buffer isn't in the RN type set). */
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function b64url(s: string): string {
  const bytes: number[] = [];
  for (const ch of s) {
    const cp = ch.codePointAt(0) as number;
    if (cp < 0x80) bytes.push(cp);
    else if (cp < 0x800) bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 63));
    else if (cp < 0x10000) bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
    else bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
  }
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const [a, b, c] = [bytes[i], bytes[i + 1], bytes[i + 2]];
    out += B64[a >> 2] + B64[((a & 3) << 4) | ((b ?? 0) >> 4)];
    if (b != null) out += B64[((b & 15) << 2) | ((c ?? 0) >> 6)];
    if (c != null) out += B64[c & 63];
  }
  return out;
}

describe('decodeBase64Url', () => {
  it('decodes URL-safe base64 with UTF-8, including the rupee sign', () => {
    const text = 'Flat ₹500 off on Myntra — code SAVE500';
    expect(decodeBase64Url(b64url(text))).toBe(text);
  });

  it('survives padding and empty input', () => {
    expect(decodeBase64Url('')).toBe('');
    expect(decodeBase64Url(b64url('a') + '==')).toBe('a');
  });
});

describe('htmlToText', () => {
  it('strips tags, scripts and styles and keeps line structure', () => {
    const html =
      '<html><head><style>.x{color:red}</style></head><body>' +
      '<div>Get <b>40% OFF</b></div><p>Use code <span>AJIO40</span></p>' +
      '<script>track()</script></body></html>';
    expect(htmlToText(html)).toBe('Get 40% OFF\nUse code AJIO40');
  });

  it('decodes entities', () => {
    expect(htmlToText('Save &#8377;300 &amp; more&nbsp;today')).toBe('Save ₹300 & more today');
  });
});

describe('extractEmailText', () => {
  const plain: GmailPart = { mimeType: 'text/plain', body: { data: b64url('Plain offer text') } };
  const html: GmailPart = { mimeType: 'text/html', body: { data: b64url('<p>HTML offer</p>') } };

  it('prefers the plain-text part of a multipart message', () => {
    const payload: GmailPart = { mimeType: 'multipart/alternative', parts: [html, plain] };
    expect(extractEmailText(payload)).toBe('Plain offer text');
  });

  it('falls back to converted HTML and handles nesting', () => {
    const payload: GmailPart = { mimeType: 'multipart/mixed', parts: [{ mimeType: 'multipart/alternative', parts: [html] }] };
    expect(extractEmailText(payload)).toBe('HTML offer');
  });

  it('returns empty for a missing payload', () => {
    expect(extractEmailText(undefined)).toBe('');
  });
});

describe('gmailQuery', () => {
  it('looks back 90 days on the first import', () => {
    expect(gmailQuery(null)).toBe('category:promotions newer_than:90d');
  });

  it('continues from the last import time in epoch seconds', () => {
    expect(gmailQuery(1_766_000_000_500)).toBe('category:promotions after:1766000000');
  });
});
