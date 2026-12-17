import type { CatalogIndex } from '@/core/catalog';
import { describeDiscount } from '@/core/format';
import { cachedWordRegExp, containsWord } from '@/core/text';
import type { Bank, CardNetwork, CardOffer, CardType, Coupon, Discount, Merchant } from '@/core/types';

import { parseExpiry } from './dates';

/**
 * Turns free text from an SMS, a notification, the clipboard or a screenshot into structured
 * offers. Pure function: no I/O, so it is easy to unit-test and safe to run anywhere.
 */

export interface ParseInput {
  text: string;
  title?: string | null;
  /** Android package name (notifications) or SMS sender address ("JD-HDFCBK-S"). */
  sender?: string | null;
  receivedAt?: number;
}

export type ParsedCoupon = Omit<Coupon, 'id' | 'createdAt' | 'redeemed' | 'source'>;
export type ParsedCardOffer = Omit<CardOffer, 'id' | 'source'>;

export interface ParseResult {
  coupon: ParsedCoupon | null;
  cardOffer: ParsedCardOffer | null;
}

/** Wildcard bank id for network-wide offers such as "10% off with RuPay cards". */
export const ANY_BANK = '*';

// ---------------------------------------------------------------------------
// Normalisation and guards
// ---------------------------------------------------------------------------

export function normalizeOfferText(raw: string): string {
  return raw
    .replace(/\u00a0/g, ' ')
    .replace(/(?:\b(?:rs|inr)\.?|₹)\s*(?=\d)/gi, '₹')
    .replace(/(\d),(?=\d{2,3}\b)/g, '$1')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

const OTP_PATTERNS = [
  /(?:otp|one[\s-]?time[\s-]?(?:password|pin|code)|verification\s+code|security\s+code|passcode|login\s+code)[^₹\d]{0,30}?\b\d{4,8}\b/i,
  /\b\d{4,8}\b[^₹\d]{0,30}?\b(?:is\s+(?:your|the)\s+)(?:otp|one[\s-]?time|verification\s+code|code)/i,
];

/** OTPs and login codes are never stored, even if the message also mentions an offer. */
export function isOtpMessage(text: string): boolean {
  return OTP_PATTERNS.some((re) => re.test(text));
}

const MASKED_ACCOUNT = /\b(?:a\/c|acct|account|card)\b[^.\n]{0,25}?(?:[x*]{2,}|ending(?:\s+(?:in|with))?)\s*\d{2,6}\b/i;
const MONEY_MOVEMENT = /\b(?:debited|credited|spent|withdrawn|txn|transaction|payment\s+(?:of|received))\b/i;
const ACCOUNT_STATUS = /\b(?:avl\.?\s*bal|available\s+(?:bal|balance|limit)|(?:total|minimum|min\.?)\s+(?:amount\s+)?due|statement\s+(?:is\s+)?generated|refund\s+(?:of|has|is|initiated|processed))\b/i;
const ORDER_STATUS = /\b(?:order|package|shipment|parcel)\b[^.\n]{0,40}\b(?:shipped|delivered|dispatched|out\s+for\s+delivery|cancelled)\b/i;

/** Bank transactions, statements and order updates: not offers. */
export function isTransactional(text: string): boolean {
  if (MASKED_ACCOUNT.test(text) && MONEY_MOVEMENT.test(text)) return true;
  return ACCOUNT_STATUS.test(text) || ORDER_STATUS.test(text);
}

const OFFER_SIGNAL =
  /\b(?:off|coupon|promo|voucher|cashback|cash\s?back|discount|offer|deal|sale|save|savings|bogo|free\s+delivery|buy\s+\d+\s+get\s+\d+)\b/i;

// ---------------------------------------------------------------------------
// Field extractors
// ---------------------------------------------------------------------------

const CODE_STOPWORDS = new Set([
  'CODE', 'COUPON', 'COUPONS', 'PROMO', 'PROMOCODE', 'OFFER', 'VALID', 'APPLY', 'USE', 'THE', 'AND', 'FOR',
  'TILL', 'NOW', 'HERE', 'BELOW', 'GET', 'SHOP', 'ORDER', 'ONLY', 'FLAT', 'EXTRA', 'UPTO', 'FREE', 'SALE',
  'NEW', 'APP', 'LINK', 'CHECKOUT', 'TODAY', 'TNC', 'OFF', 'CASHBACK', 'DEAL', 'DEALS', 'VOUCHER', 'WITH',
  'YOUR', 'CARD', 'CARDS', 'BANK', 'CREDIT', 'DEBIT', 'UPI', 'WALLET', 'APPLIED', 'AUTO', 'NONE', 'NEEDED',
]);

const AFTER_CODE_DISQUALIFIERS = /^\s*(?:bank|card|cards|credit|debit|upi|wallet|app|pay|netbanking)\b/i;

export function extractCode(text: string, reserved: Set<string> = new Set()): string | null {
  const patterns: { re: RegExp; strict: boolean }[] = [
    {
      re: /\b(?:promo\s*code|coupon\s*code|voucher\s*code|discount\s*code|offer\s*code|code|coupon|voucher)\b\s*(?:is|:|-|=|–)?\s*["'“‘`*]?([A-Za-z0-9][A-Za-z0-9-]{2,19})/gi,
      strict: false,
    },
    { re: /\b(?:use|apply|redeem|enter)\s+["'“‘`*]?([A-Z0-9][A-Z0-9-]{3,19})\b/g, strict: true },
  ];
  for (const { re, strict } of patterns) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const candidate = m[1].replace(/-+$/, '');
      const rest = text.slice(m.index + m[0].length);
      if (candidate.length < 4) continue;
      if (candidate !== candidate.toUpperCase()) continue;
      if (!/[A-Z]/.test(candidate)) continue;
      if (CODE_STOPWORDS.has(candidate) || reserved.has(candidate)) continue;
      if (AFTER_CODE_DISQUALIFIERS.test(rest)) continue;
      if (strict && !/\d/.test(candidate) && candidate.length < 5) continue;
      return candidate;
    }
  }
  return null;
}

function money(s: string): number {
  return parseFloat(s.replace(/,/g, ''));
}

const PERCENT = /(?:^|[^\d.])(\d{1,2}(?:\.\d+)?)\s*%\s*(instant\s+)?(off|discount|cash\s?back|back|savings)?/gi;
const FLAT = /₹(\d+(?:\.\d+)?)(k)?\s*(?:\/-)?\s*(?:instant\s+)?(off|discount|cash\s?back|back)\b/i;
const FLAT_PREFIXED = /\b(?:flat|save|extra|instant\s+discount\s+of|discount\s+of|cashback\s+of|get)\s+₹(\d+(?:\.\d+)?)(k)?\b/i;
const MAX_CAP = /\b(?:up\s*to|upto|max(?:imum)?(?:\s+(?:discount|cashback|benefit))?(?:\s+of)?|capped\s+at)\s*₹(\d+(?:\.\d+)?)(k)?/i;
const MIN_ORDER =
  /\b(?:min(?:imum)?\.?\s*(?:order|purchase|cart|spend|txn|transaction|booking|bill)?\s*(?:value|amount)?\s*(?:of|above|:)?|on\s+(?:a\s+)?(?:orders?|purchases?|spends?|bookings?|transactions?|txns?|shopping|bills?)\s+(?:of\s+)?(?:above|over|worth|of|>=?)?|above|over)\s*₹(\d+(?:\.\d+)?)(k)?/i;

function amount(num: string, k: string | undefined): number {
  return money(num) * (k ? 1000 : 1);
}

export function extractDiscount(text: string): Discount {
  const d: Discount = { kind: 'unknown', value: null, maxDiscount: null, minOrder: null, cashback: false };

  // Prefer a percentage that is explicitly an "off/cashback" figure; fall back to the first one.
  let percent: RegExpExecArray | null = null;
  let firstPercent: RegExpExecArray | null = null;
  PERCENT.lastIndex = 0;
  let pm: RegExpExecArray | null;
  while ((pm = PERCENT.exec(text)) !== null) {
    firstPercent ??= pm;
    if (pm[3]) {
      percent = pm;
      break;
    }
  }
  percent ??= firstPercent;

  const cap = text.match(MAX_CAP);
  const min = text.match(MIN_ORDER);
  if (min) d.minOrder = amount(min[1], min[2]);

  if (percent) {
    d.kind = 'percent';
    d.value = parseFloat(percent[1]);
    if (cap) d.maxDiscount = amount(cap[1], cap[2]);
    d.cashback = /cash\s?back|\bback\b/i.test(percent[3] ?? '') || /cash\s?back/i.test(text);
    return d;
  }

  const flat = text.match(FLAT) ?? text.match(FLAT_PREFIXED);
  if (flat) {
    const value = amount(flat[1], flat[2]);
    // "on orders above ₹999" must not be mistaken for the discount itself.
    if (d.minOrder == null || value !== d.minOrder) {
      d.kind = 'flat';
      d.value = value;
      d.cashback = /cash\s?back|\bback\b/i.test(flat[3] ?? '') || /cash\s?back/i.test(text);
      return d;
    }
  }

  if (cap && OFFER_SIGNAL.test(text)) {
    // "Get up to ₹500 cashback": treat the ceiling as the value.
    d.kind = 'flat';
    d.value = amount(cap[1], cap[2]);
    d.cashback = /cash\s?back/i.test(text);
  }
  return d;
}

function extractLink(text: string): string | null {
  const m = text.match(/\bhttps?:\/\/[^\s<>"')]+/i) ?? text.match(/\b(?:bit\.ly|amzn\.to|fkrt\.it|myntr\.it|t\.co)\/[^\s<>"')]+/i);
  if (!m) return null;
  const url = m[0].replace(/[.,;:!?]+$/, '');
  return url.startsWith('http') ? url : `https://${url}`;
}

/** Splits on sentence ends without breaking amounts ("₹1.5k") or dates ("31.12.2026"). */
function sentences(text: string): string[] {
  return text
    .split(/\n+|[.!?](?=\s|$)|\|/)
    .map((s) => s.trim())
    .filter(Boolean);
}

// ---------------------------------------------------------------------------
// Merchant and bank detection
// ---------------------------------------------------------------------------

function headerCore(sender: string): string | null {
  if (/^\+?\d[\d\s-]+$/.test(sender)) return null; // a phone number, not a DLT header
  if (sender.includes('.')) return null; // an Android package name, not an SMS sender
  const parts = sender.toUpperCase().split(/[-_\s]+/).filter(Boolean);
  if (parts.length === 0) return null;
  return parts.reduce((a, b) => (b.length > a.length ? b : a)).replace(/[^A-Z0-9]/g, '');
}

function skeleton(s: string): string {
  return s[0] + s.slice(1).replace(/[AEIOU]/g, '');
}

function headerMatchesAlias(core: string, alias: string, allowPrefix: boolean): boolean {
  const compact = alias.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (compact.length < 4 || core.length < 4) return compact === core;
  if (compact === core) return true;
  if (core.length >= 5 && compact.startsWith(core)) return true;
  if (core.length >= 5 && skeleton(compact) === skeleton(core)) return true;
  return allowPrefix && core.length >= 5 && core.startsWith(compact.slice(0, 4));
}

function firstIndex(text: string, aliases: string[], hyphenIsWordChar = false): number {
  let best = -1;
  for (const a of aliases) {
    const m = cachedWordRegExp(a, hyphenIsWordChar).exec(text);
    if (m && (best === -1 || m.index < best)) best = m.index;
  }
  return best;
}

export function detectMerchantInText(text: string, index: CatalogIndex): Merchant | null {
  let best: { m: Merchant; at: number; payments: boolean } | null = null;
  for (const m of index.catalog.merchants) {
    const at = firstIndex(text, m.aliases);
    if (at === -1) continue;
    const payments = m.kind === 'payments';
    // A shopping/food merchant named in the text beats a payments app ("₹50 off on Swiggy via PhonePe").
    if (!best || (best.payments && !payments) || (best.payments === payments && at < best.at)) {
      best = { m, at, payments };
    }
  }
  return best?.m ?? null;
}

export function detectMerchantFromSender(sender: string | null | undefined, index: CatalogIndex): Merchant | null {
  if (!sender) return null;
  const byPackage = index.merchantByPackage.get(sender);
  if (byPackage) return byPackage;
  const core = headerCore(sender);
  if (!core) return null;
  for (const m of index.catalog.merchants) {
    if (m.smsHeaders?.includes(core)) return m;
  }
  for (const m of index.catalog.merchants) {
    if (m.aliases.some((a) => headerMatchesAlias(core, a, false))) return m;
  }
  return null;
}

export function detectBankFromSender(sender: string | null | undefined, index: CatalogIndex): Bank | null {
  if (!sender) return null;
  const core = headerCore(sender);
  if (!core) return null;
  for (const b of index.catalog.banks) {
    if (b.smsHeaders?.includes(core)) return b;
  }
  for (const b of index.catalog.banks) {
    if (b.aliases.some((a) => headerMatchesAlias(core, a, true))) return b;
  }
  return null;
}

export function detectBankInText(text: string, index: CatalogIndex): Bank | null {
  let best: { b: Bank; at: number } | null = null;
  for (const b of index.catalog.banks) {
    const at = firstIndex(text, b.aliases);
    if (at !== -1 && (!best || at < best.at)) best = { b, at };
  }
  return best?.b ?? null;
}

const CARD_MENTION = /\b(?:credit|debit)\s*cards?\b|\bcards?\b/i;

function detectCardType(text: string): CardType | 'any' {
  const credit = /\bcredit\s*cards?\b/i.test(text);
  const debit = /\bdebit\s*cards?\b/i.test(text);
  if (credit && !debit) return 'credit';
  if (debit && !credit) return 'debit';
  return 'any';
}

function detectNetworks(text: string): CardNetwork[] {
  const out: CardNetwork[] = [];
  if (/\brupay\b/i.test(text)) out.push('rupay');
  if (/\bvisa\b/i.test(text)) out.push('visa');
  if (/\bmaster\s?card\b/i.test(text)) out.push('mastercard');
  if (/\bdiners\b/i.test(text)) out.push('diners');
  return out;
}

function detectCardVariants(text: string, bank: Bank): string[] {
  return bank.cards
    .filter((c) => {
      const multiWord = /\s/.test(c.name.trim());
      if (multiWord) return containsWord(text, c.name);
      return cachedWordRegExp(`${c.name} card`).test(text) || cachedWordRegExp(`${c.name} credit card`).test(text) || cachedWordRegExp(`${c.name} debit card`).test(text);
    })
    .map((c) => c.id);
}

function detectCategories(text: string, index: CatalogIndex): string[] {
  return index.catalog.categories
    .filter((c) => c.keywords.some((k) => containsWord(text, k, true)))
    .map((c) => c.id);
}

/** Merchant and bank names in upper case: these are never coupon codes. */
function reservedWords(index: CatalogIndex): Set<string> {
  const out = new Set<string>();
  for (const m of index.catalog.merchants) for (const a of m.aliases) out.add(a.toUpperCase().replace(/[^A-Z0-9]/g, ''));
  for (const b of index.catalog.banks) for (const a of b.aliases) out.add(a.toUpperCase().replace(/[^A-Z0-9]/g, ''));
  return out;
}

const reservedCache = new WeakMap<CatalogIndex, Set<string>>();

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export function parseOffer(input: ParseInput, index: CatalogIndex): ParseResult | null {
  const receivedAt = input.receivedAt ?? Date.now();
  const raw = [input.title, input.text].filter((s): s is string => !!s && s.trim().length > 0).join('\n');
  if (!raw) return null;
  const text = normalizeOfferText(raw);

  if (isOtpMessage(text)) return null;

  let reserved = reservedCache.get(index);
  if (!reserved) {
    reserved = reservedWords(index);
    reservedCache.set(index, reserved);
  }

  const code = extractCode(text, reserved);
  if (!code && isTransactional(text)) return null;
  if (!code && !OFFER_SIGNAL.test(text)) return null;

  const expiresAt = parseExpiry(text, receivedAt);
  const link = extractLink(text);

  // --- Bank / card offer ---------------------------------------------------
  const senderBank = detectBankFromSender(input.sender, index);
  const textBank = detectBankInText(text, index);
  const bank = textBank ?? senderBank;
  const networks = detectNetworks(text);
  const hasCardMention = CARD_MENTION.test(text);
  const isBankOffer = (bank != null && (hasCardMention || senderBank != null)) || (bank == null && networks.length > 0 && hasCardMention);

  const all = sentences(text);
  const bankSentences = isBankOffer
    ? all.filter((s) => (bank ? bank.aliases.some((a) => containsWord(s, a)) || (senderBank != null && CARD_MENTION.test(s)) : detectNetworks(s).length > 0))
    : [];
  const otherText = all.filter((s) => !bankSentences.includes(s)).join('. ');

  const merchant = detectMerchantInText(text, index) ?? detectMerchantFromSender(input.sender, index);

  let cardOffer: ParsedCardOffer | null = null;
  if (isBankOffer) {
    let discount = extractDiscount(bankSentences.join('. '));
    if (discount.kind === 'unknown' && !code) discount = extractDiscount(text);
    if (!code && discount.kind !== 'unknown') {
      // Terms often sit in their own sentence ("Min txn Rs 3,000."); without a competing coupon they belong to the bank offer.
      const whole = extractDiscount(text);
      discount = {
        ...discount,
        minOrder: discount.minOrder ?? whole.minOrder,
        maxDiscount: discount.maxDiscount ?? (discount.kind === 'percent' ? whole.maxDiscount : null),
      };
    }
    if (discount.kind !== 'unknown') {
      const scope = bankSentences.join('. ') || text;
      const cardType = detectCardType(scope);
      const merchantIds = merchant && merchant.kind !== 'payments' ? [merchant.id] : [];
      const categoryIds = merchantIds.length ? [] : detectCategories(scope, index);
      const bankLabel = bank ? bank.name : networks.map((n) => n.toUpperCase()).join('/');
      const cardLabel = cardType === 'any' ? 'cards' : `${cardType} cards`;
      cardOffer = {
        bankId: bank?.id ?? ANY_BANK,
        cardIds: bank ? detectCardVariants(text, bank) : [],
        networks,
        cardType,
        merchantIds,
        categoryIds,
        title: `${describeDiscount(discount)} with ${bankLabel} ${cardLabel}${merchant ? ` on ${merchant.name}` : ''}`,
        discount,
        code: null,
        validUntil: expiresAt,
        rawText: raw,
      };
    }
  }

  // --- Merchant coupon / offer --------------------------------------------
  let coupon: ParsedCoupon | null = null;
  const couponText = isBankOffer ? otherText : text;
  const couponDiscount = extractDiscount(couponText || text);
  const wantsCoupon = code != null || (!isBankOffer && merchant != null && couponDiscount.kind !== 'unknown');
  if (wantsCoupon) {
    const discount = code != null && couponDiscount.kind === 'unknown' && !isBankOffer ? extractDiscount(text) : couponDiscount;
    const firstLine = raw.split('\n').find((l) => l.trim())?.trim() ?? 'Offer';
    coupon = {
      title: describeDiscount(discount) ?? (code ? `Code ${code}` : firstLine.slice(0, 60)),
      code,
      merchantId: merchant?.id ?? null,
      merchantName: merchant?.name ?? null,
      discount,
      expiresAt,
      sourceApp: input.sender ?? null,
      rawText: raw,
      link,
    };
  }

  if (!coupon && !cardOffer) return null;
  return { coupon, cardOffer };
}
