/** Small text helpers shared by the parser and the search engine. */

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Builds a case-insensitive whole-word matcher. Lookbehind is avoided on purpose so the
 * pattern works on every JS engine React Native ships.
 * `hyphenIsWordChar` keeps "auto" from matching "auto-debit".
 */
export function wordRegExp(phrase: string, hyphenIsWordChar = false): RegExp {
  const boundary = hyphenIsWordChar ? '[^a-z0-9-]' : '[^a-z0-9]';
  const body = escapeRegExp(phrase.toLowerCase()).replace(/\s+/g, '\\s+');
  return new RegExp(`(?:^|${boundary})${body}(?=$|${boundary})`, 'i');
}

const regexCache = new Map<string, RegExp>();

/** Same as wordRegExp but memoised; the returned RegExp is not global, so it is safe to share. */
export function cachedWordRegExp(phrase: string, hyphenIsWordChar = false): RegExp {
  const key = `${hyphenIsWordChar ? 1 : 0}:${phrase}`;
  let re = regexCache.get(key);
  if (!re) {
    re = wordRegExp(phrase, hyphenIsWordChar);
    regexCache.set(key, re);
  }
  return re;
}

export function containsWord(text: string, phrase: string, hyphenIsWordChar = false): boolean {
  return cachedWordRegExp(phrase, hyphenIsWordChar).test(text);
}

/** Lowercase, strip punctuation except spaces and hyphens, collapse whitespace. */
export function normalizeQuery(q: string): string {
  return q
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Very small English stemmer: good enough for "sunglasses" ↔ "sunglass", "shoes" ↔ "shoe". */
export function stem(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return word.slice(0, -3) + 'y';
  if (word.length > 4 && /(sses|shes|ches|xes)$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

/** Deterministic, fast, non-cryptographic hash (djb2) rendered in base 36. */
export function hashString(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

export function newId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}
