import type { Discount } from '@/core/types';

/** Formats rupees with Indian digit grouping (1,50,000) without relying on Intl. */
export function formatRupees(amount: number): string {
  const rounded = Math.round(amount);
  const negative = rounded < 0;
  const digits = String(Math.abs(rounded));
  let out: string;
  if (digits.length <= 3) {
    out = digits;
  } else {
    const last3 = digits.slice(-3);
    const rest = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    out = `${rest},${last3}`;
  }
  return `${negative ? '-' : ''}₹${out}`;
}

/** "10% off up to ₹150", "Flat ₹200 off", "₹100 cashback" — or null when nothing is known. */
export function describeDiscount(d: Discount): string | null {
  if (d.kind === 'percent' && d.value != null) {
    const base = `${trimNumber(d.value)}% ${d.cashback ? 'cashback' : 'off'}`;
    return d.maxDiscount != null ? `${base} up to ${formatRupees(d.maxDiscount)}` : base;
  }
  if (d.kind === 'flat' && d.value != null) {
    return d.cashback ? `${formatRupees(d.value)} cashback` : `Flat ${formatRupees(d.value)} off`;
  }
  return null;
}

export function describeConditions(d: Discount): string | null {
  return d.minOrder != null ? `Min. order ${formatRupees(d.minOrder)}` : null;
}

function trimNumber(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '');
}

const DAY = 24 * 60 * 60 * 1000;

/** "Expires today", "Expires in 3 days", "Expired" … */
export function describeExpiry(expiresAt: number | null, now: number = Date.now()): string | null {
  if (expiresAt == null) return null;
  if (expiresAt < now) return 'Expired';
  const days = Math.floor((expiresAt - now) / DAY);
  if (days === 0) return 'Expires today';
  if (days === 1) return 'Expires tomorrow';
  if (days < 30) return `Expires in ${days} days`;
  const d = new Date(expiresAt);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `Valid till ${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
}
