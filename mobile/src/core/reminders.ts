import type { Coupon } from '@/core/types';

/**
 * Plans local "offers are expiring" notifications from the user's saved coupons.
 * Pure logic (no Expo imports) so it can be unit-tested; scheduling lives in
 * src/services/reminders.ts.
 */
export interface PlannedReminder {
  /** Stable id so rescheduling replaces instead of duplicating. */
  id: string;
  /** Epoch ms when the notification should appear. */
  fireAt: number;
  title: string;
  body: string;
}

const DAY = 24 * 60 * 60 * 1000;
/** Android caps scheduled alarms; stay well under it. */
export const MAX_REMINDERS = 20;

function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function at(dayStart: number, hour: number, minute: number): number {
  return dayStart + (hour * 60 + minute) * 60 * 1000;
}

function names(coupons: Coupon[]): string {
  const seen: string[] = [];
  for (const c of coupons) {
    const n = c.merchantName ?? c.title;
    if (n && !seen.includes(n)) seen.push(n);
  }
  const shown = seen.slice(0, 3).join(', ');
  return seen.length > 3 ? `${shown} +${seen.length - 3} more` : shown;
}

function plan(id: string, fireAt: number, when: 'today' | 'tomorrow', coupons: Coupon[]): PlannedReminder {
  const n = coupons.length;
  const single = n === 1 ? coupons[0] : null;
  return {
    id,
    fireAt,
    title: n === 1 ? `An offer expires ${when}` : `${n} offers expire ${when}`,
    body:
      single?.code != null
        ? `${names(coupons)} — code ${single.code}. Use it before it's gone.`
        : `${names(coupons)} — open CouponVault to use ${n === 1 ? 'it' : 'them'}.`,
  };
}

/**
 * One reminder the evening before (18:00) and one the morning of (09:30) each day
 * on which offers expire. Redeemed, already-expired and no-expiry coupons are skipped.
 * Soonest first, capped at [MAX_REMINDERS].
 */
export function planExpiryReminders(coupons: Coupon[], now: number): PlannedReminder[] {
  const byDay = new Map<number, Coupon[]>();
  for (const c of coupons) {
    if (c.redeemed || c.expiresAt == null || c.expiresAt <= now) continue;
    const day = startOfDay(c.expiresAt);
    const list = byDay.get(day);
    if (list) list.push(c);
    else byDay.set(day, [c]);
  }

  const out: PlannedReminder[] = [];
  for (const [day, list] of byDay) {
    out.push(plan(`expiry:${day}:eve`, at(day - DAY, 18, 0), 'tomorrow', list));
    out.push(plan(`expiry:${day}:day`, at(day, 9, 30), 'today', list));
  }
  return out
    .filter((p) => p.fireAt > now + 60 * 1000)
    .sort((a, b) => a.fireAt - b.fireAt)
    .slice(0, MAX_REMINDERS);
}
