import type { Discount } from '@/core/types';

/**
 * Estimated rupee saving of a discount on a purchase of `price`.
 * Returns 0 when the minimum order isn't met, null when it can't be estimated.
 */
export function estimateSaving(d: Discount, price: number): number | null {
  if (d.value == null || d.kind === 'unknown') return null;
  if (d.minOrder != null && price < d.minOrder) return 0;
  if (d.kind === 'flat') return Math.min(d.value, price);
  const raw = (price * d.value) / 100;
  return Math.round(d.maxDiscount != null ? Math.min(raw, d.maxDiscount) : raw);
}

/**
 * Ranking score when the user hasn't typed a price: the "headline" value of the offer.
 * Flat → its value; percent → its cap, or value × 20 (≈ saving on a ₹2,000 basket).
 */
export function nominalValue(d: Discount): number {
  if (d.value == null || d.kind === 'unknown') return 0;
  if (d.kind === 'flat') return d.value;
  return d.maxDiscount ?? d.value * 20;
}

/**
 * Coupon is applied first (it changes the cart price), then the bank offer on what remains,
 * which is how Indian checkouts usually stack them.
 */
export function estimateStackedSaving(coupon: Discount | null, card: Discount | null, price: number): number | null {
  const c = coupon ? estimateSaving(coupon, price) : null;
  const afterCoupon = price - (c ?? 0);
  const k = card ? estimateSaving(card, afterCoupon) : null;
  if (c == null && k == null) return null;
  return (c ?? 0) + (k ?? 0);
}
