import { hashString } from '@/core/text';
import type { CardOffer, Coupon } from '@/core/types';

/**
 * The same offer often arrives twice (SMS + app notification, or a re-sent promo).
 * These keys collapse such duplicates while keeping genuinely different offers apart.
 */

function day(ts: number | null): string {
  if (ts == null) return '';
  const d = new Date(ts);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function textFingerprint(raw: string | null | undefined): string {
  if (!raw) return '';
  return hashString(raw.toLowerCase().replace(/https?:\/\/\S+/g, '').replace(/[^a-z0-9₹%]/g, ''));
}

export function couponDedupeKey(c: Pick<Coupon, 'merchantId' | 'merchantName' | 'sourceApp' | 'code' | 'discount' | 'expiresAt' | 'rawText' | 'title'>): string {
  const who = c.merchantId ?? c.merchantName?.toLowerCase() ?? c.sourceApp ?? '';
  const d = c.discount;
  const parts = [who, c.code ?? '', d.kind, d.value ?? '', d.maxDiscount ?? '', d.minOrder ?? '', day(c.expiresAt)];
  // Without a code or a figure, only the text can tell two offers apart.
  if (!c.code && d.kind === 'unknown') parts.push(textFingerprint(c.rawText ?? c.title));
  return `c:${parts.join('|')}`;
}

export function cardOfferDedupeKey(o: Pick<CardOffer, 'bankId' | 'cardIds' | 'networks' | 'cardType' | 'merchantIds' | 'categoryIds' | 'discount' | 'validUntil'>): string {
  const d = o.discount;
  return `o:${[
    o.bankId,
    [...o.cardIds].sort().join(','),
    [...o.networks].sort().join(','),
    o.cardType,
    [...o.merchantIds].sort().join(','),
    [...o.categoryIds].sort().join(','),
    d.kind,
    d.value ?? '',
    d.maxDiscount ?? '',
    d.minOrder ?? '',
    day(o.validUntil),
  ].join('|')}`;
}
