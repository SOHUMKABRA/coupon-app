import type { CatalogIndex } from '@/core/catalog';
import { ANY_BANK } from '@/core/parser/offer-parser';
import { containsWord, normalizeQuery, stem } from '@/core/text';
import type { CardOffer, Category, Coupon, Merchant, UserCard } from '@/core/types';

import { estimateSaving, estimateStackedSaving, nominalValue } from './savings';

/**
 * "I want to buy sunglasses" → which merchants sell them, which of my coupons work there,
 * which of my cards have an offer there, and how much I'd save. Pure function.
 */

export interface SearchContext {
  index: CatalogIndex;
  coupons: Coupon[];
  cardOffers: CardOffer[];
  cards: UserCard[];
  installedPackages: Set<string>;
  now?: number;
}

export interface CouponMatch {
  coupon: Coupon;
  saving: number | null;
  score: number;
}

export interface CardOfferMatch {
  offer: CardOffer;
  /** The user's cards that qualify. */
  cards: UserCard[];
  saving: number | null;
  score: number;
}

export interface MerchantResult {
  merchant: Merchant;
  installed: boolean;
  coupons: CouponMatch[];
  cardOffers: CardOfferMatch[];
  best: { coupon: CouponMatch | null; cardOffer: CardOfferMatch | null; saving: number | null; score: number };
  redirectUrl: string;
}

export interface SearchResult {
  query: string;
  categories: Category[];
  /** Merchants the user typed by name ("myntra"). */
  namedMerchants: Merchant[];
  merchants: MerchantResult[];
  /** Coupons whose text mentions the query but whose merchant is unknown or outside the match. */
  textMatches: Coupon[];
}

function tokenMatchesKeyword(queryNorm: string, tokens: string[], keyword: string): boolean {
  const kw = keyword.toLowerCase();
  if (kw.includes(' ')) return queryNorm.includes(kw);
  const kwStem = stem(kw.replace(/-/g, ''));
  return tokens.some((t) => {
    const ts = stem(t.replace(/-/g, ''));
    if (ts === kwStem) return true;
    // Prefix while typing ("sungl" → "sunglasses"), only for reasonably long input.
    return t.length >= 4 && kw.startsWith(t);
  });
}

export function matchCategories(query: string, index: CatalogIndex): Category[] {
  const q = normalizeQuery(query);
  if (!q) return [];
  const tokens = q.split(' ');
  return index.catalog.categories.filter(
    (c) => tokenMatchesKeyword(q, tokens, c.name) || c.keywords.some((k) => tokenMatchesKeyword(q, tokens, k)),
  );
}

export function matchMerchantsByName(query: string, index: CatalogIndex): Merchant[] {
  const q = normalizeQuery(query);
  if (!q) return [];
  const tokens = q.split(' ');
  return index.catalog.merchants.filter((m) =>
    [m.name, ...m.aliases].some((a) => {
      const an = normalizeQuery(a);
      if (!an) return false;
      // Whole words only, so "cola" doesn't find Ola and "credit card" doesn't find CRED.
      if (q === an || tokens.includes(an) || containsWord(q, an)) return true;
      // Partial typing of a single word ("myn" → Myntra).
      return tokens.length === 1 && q.length >= 3 && an.startsWith(q);
    }),
  );
}

export function buildRedirectUrl(merchant: Merchant, query: string): string {
  const q = query.trim();
  if (!merchant.searchUrl || !q) return merchant.website;
  const slug = normalizeQuery(q).replace(/\s+/g, '-');
  return merchant.searchUrl.replace('{q}', encodeURIComponent(q)).replace('{slug}', encodeURIComponent(slug));
}

export function isActive(expiresAt: number | null, now: number): boolean {
  return expiresAt == null || expiresAt >= now;
}

/** Which of the user's cards qualify for an offer. */
export function qualifyingCards(offer: CardOffer, cards: UserCard[]): UserCard[] {
  return cards.filter((card) => {
    if (offer.bankId !== ANY_BANK && offer.bankId !== card.bankId) return false;
    if (offer.cardIds.length && (!card.cardId || !offer.cardIds.includes(card.cardId))) return false;
    if (offer.networks.length && !offer.networks.includes(card.network)) return false;
    if (offer.cardType !== 'any' && offer.cardType !== card.cardType) return false;
    return true;
  });
}

/** Does a card offer apply at this merchant, given the categories the user is shopping for? */
export function cardOfferAppliesAt(offer: CardOffer, merchant: Merchant, categoryIds: Set<string>): boolean {
  if (offer.merchantIds.length) return offer.merchantIds.includes(merchant.id);
  if (offer.categoryIds.length) {
    const relevant = offer.categoryIds.filter((c) => merchant.categories.includes(c));
    // When shopping for a category, the offer must cover that category; otherwise any overlap counts.
    return categoryIds.size ? relevant.some((c) => categoryIds.has(c)) : relevant.length > 0;
  }
  // No merchant/category restriction: a general online-spend offer.
  return merchant.kind !== 'payments';
}

export function search(query: string, ctx: SearchContext, price: number | null = null): SearchResult {
  const now = ctx.now ?? Date.now();
  const categories = matchCategories(query, ctx.index);
  const namedMerchants = matchMerchantsByName(query, ctx.index);
  const categoryIds = new Set(categories.map((c) => c.id));

  const merchantSet = new Map<string, Merchant>();
  for (const m of namedMerchants) merchantSet.set(m.id, m);
  for (const m of ctx.index.catalog.merchants) {
    if (m.categories.some((c) => categoryIds.has(c))) merchantSet.set(m.id, m);
  }

  const activeCoupons = ctx.coupons.filter((c) => !c.redeemed && isActive(c.expiresAt, now));
  const activeOffers = ctx.cardOffers.filter((o) => isActive(o.validUntil, now));

  const results: MerchantResult[] = [];
  for (const merchant of merchantSet.values()) {
    const coupons: CouponMatch[] = activeCoupons
      .filter((c) => c.merchantId === merchant.id)
      .map((coupon) => {
        const saving = price != null ? estimateSaving(coupon.discount, price) : null;
        return { coupon, saving, score: saving ?? nominalValue(coupon.discount) };
      })
      .sort((a, b) => b.score - a.score);

    const cardOffers: CardOfferMatch[] = [];
    for (const offer of activeOffers) {
      if (!cardOfferAppliesAt(offer, merchant, categoryIds)) continue;
      const cards = qualifyingCards(offer, ctx.cards);
      if (!cards.length) continue;
      const saving = price != null ? estimateSaving(offer.discount, price) : null;
      cardOffers.push({ offer, cards, saving, score: saving ?? nominalValue(offer.discount) });
    }
    cardOffers.sort((a, b) => b.score - a.score);

    const bestCoupon = coupons[0] ?? null;
    const bestCard = cardOffers[0] ?? null;
    const saving =
      price != null ? estimateStackedSaving(bestCoupon?.coupon.discount ?? null, bestCard?.offer.discount ?? null, price) : null;
    const score = saving ?? (bestCoupon?.score ?? 0) + (bestCard?.score ?? 0);

    results.push({
      merchant,
      installed: merchant.packages.some((p) => ctx.installedPackages.has(p)),
      coupons,
      cardOffers,
      best: { coupon: bestCoupon, cardOffer: bestCard, saving, score },
      redirectUrl: buildRedirectUrl(merchant, query),
    });
  }

  results.sort((a, b) => {
    const hasA = a.coupons.length + a.cardOffers.length > 0 ? 1 : 0;
    const hasB = b.coupons.length + b.cardOffers.length > 0 ? 1 : 0;
    if (hasA !== hasB) return hasB - hasA;
    if (a.best.score !== b.best.score) return b.best.score - a.best.score;
    if (a.installed !== b.installed) return a.installed ? -1 : 1;
    return a.merchant.name.localeCompare(b.merchant.name);
  });

  const q = normalizeQuery(query);
  const tokens = q.split(' ').filter((t) => t.length >= 3);
  const textMatches = tokens.length
    ? activeCoupons.filter((c) => {
        if (c.merchantId && merchantSet.has(c.merchantId)) return false;
        const hay = `${c.title} ${c.rawText ?? ''}`.toLowerCase();
        return tokens.some((t) => hay.includes(t) || hay.includes(stem(t)));
      })
    : [];

  return { query, categories, namedMerchants, merchants: results, textMatches };
}
