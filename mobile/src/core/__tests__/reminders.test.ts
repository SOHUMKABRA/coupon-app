import { MAX_REMINDERS, planExpiryReminders } from '@/core/reminders';
import type { Coupon } from '@/core/types';

const DAY = 24 * 60 * 60 * 1000;
// A fixed "now": 10:00 local time so same-day scheduling is predictable.
const NOW = new Date(2026, 11, 20, 10, 0).getTime();

let seq = 0;
function coupon(over: Partial<Coupon>): Coupon {
  return {
    id: `c${seq++}`,
    title: 'Flat ₹400 off',
    code: null,
    merchantId: 'myntra',
    merchantName: 'Myntra',
    discount: { kind: 'flat', value: 400, maxDiscount: null, minOrder: null, cashback: false },
    expiresAt: NOW + 3 * DAY,
    source: 'notification',
    sourceApp: 'com.myntra.android',
    rawText: null,
    link: null,
    redeemed: false,
    createdAt: NOW - DAY,
    ...over,
  };
}

function endOfDay(daysFromNow: number): number {
  const d = new Date(NOW + daysFromNow * DAY);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

describe('planExpiryReminders', () => {
  it('plans an evening-before and a morning-of reminder per expiry day', () => {
    const plans = planExpiryReminders([coupon({ expiresAt: endOfDay(3) })], NOW);
    expect(plans).toHaveLength(2);
    const [eve, day] = plans;
    expect(new Date(eve.fireAt).getHours()).toBe(18);
    expect(new Date(day.fireAt).getHours()).toBe(9);
    expect(eve.title).toBe('An offer expires tomorrow');
    expect(day.title).toBe('An offer expires today');
    expect(eve.fireAt).toBeLessThan(day.fireAt);
  });

  it('groups coupons expiring the same day and names up to three merchants', () => {
    const plans = planExpiryReminders(
      [
        coupon({ expiresAt: endOfDay(2), merchantName: 'Myntra' }),
        coupon({ expiresAt: endOfDay(2), merchantName: 'AJIO' }),
        coupon({ expiresAt: endOfDay(2), merchantName: 'Nykaa' }),
        coupon({ expiresAt: endOfDay(2), merchantName: 'Swiggy' }),
      ],
      NOW,
    );
    expect(plans).toHaveLength(2);
    expect(plans[0].title).toBe('4 offers expire tomorrow');
    expect(plans[0].body).toContain('Myntra, AJIO, Nykaa +1 more');
  });

  it('mentions the code when a single coupon has one', () => {
    const plans = planExpiryReminders([coupon({ expiresAt: endOfDay(1), code: 'FLAT400' })], NOW);
    expect(plans[0].body).toContain('code FLAT400');
  });

  it('skips redeemed, expired and never-expiring coupons', () => {
    const plans = planExpiryReminders(
      [
        coupon({ redeemed: true }),
        coupon({ expiresAt: NOW - DAY }),
        coupon({ expiresAt: null }),
      ],
      NOW,
    );
    expect(plans).toHaveLength(0);
  });

  it('drops reminder times already in the past', () => {
    // Expires tonight: the "evening before" (yesterday 18:00) and this morning 09:30 are gone.
    const plans = planExpiryReminders([coupon({ expiresAt: endOfDay(0) })], NOW);
    expect(plans).toHaveLength(0);
  });

  it('caps the number of reminders and keeps the soonest', () => {
    const many = Array.from({ length: 30 }, (_, i) => coupon({ expiresAt: endOfDay(i + 2) }));
    const plans = planExpiryReminders(many, NOW);
    expect(plans).toHaveLength(MAX_REMINDERS);
    for (let i = 1; i < plans.length; i++) expect(plans[i].fireAt).toBeGreaterThanOrEqual(plans[i - 1].fireAt);
  });

  it('gives stable ids so rescheduling replaces instead of duplicating', () => {
    const c = coupon({ expiresAt: endOfDay(4) });
    const a = planExpiryReminders([c], NOW).map((p) => p.id);
    const b = planExpiryReminders([c], NOW + 1000).map((p) => p.id);
    expect(a).toEqual(b);
  });
});
