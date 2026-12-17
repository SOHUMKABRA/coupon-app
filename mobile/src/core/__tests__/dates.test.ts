import { parseExpiry } from '@/core/parser/dates';

const received = new Date(2026, 11, 17, 10, 0, 0).getTime();
const endOf = (y: number, m: number, d: number) => new Date(y, m, d, 23, 59, 59, 999).getTime();

describe('parseExpiry', () => {
  it.each([
    ['valid till 31/12/2026', endOf(2026, 11, 31)],
    ['Offer ends on 31-12-26', endOf(2026, 11, 31)],
    ['Valid upto 31.12.2026', endOf(2026, 11, 31)],
    ['Valid till Dec 31, 2026', endOf(2026, 11, 31)],
    ["Valid till 25th Dec'26", endOf(2026, 11, 25)],
    ['Expires on 31 December 2026', endOf(2026, 11, 31)],
    ['valid till 2026-12-20', endOf(2026, 11, 20)],
  ])('%s', (text, expected) => {
    expect(parseExpiry(text, received)).toBe(expected);
  });

  it('rolls a year-less date into next year when it is clearly past', () => {
    expect(parseExpiry('Valid till 5 Jan', received)).toBe(endOf(2027, 0, 5));
  });

  it('keeps a recently passed year-less date in the current year (offer already expired)', () => {
    expect(parseExpiry('Valid till 10 Dec', received)).toBe(endOf(2026, 11, 10));
  });

  it('reads relative expiries', () => {
    expect(parseExpiry('Hurry, ends tonight!', received)).toBe(endOf(2026, 11, 17));
    expect(parseExpiry('Sale ends tomorrow', received)).toBe(endOf(2026, 11, 18));
    expect(parseExpiry('Coupon valid for 3 days', received)).toBe(endOf(2026, 11, 20));
    expect(parseExpiry('Only 48 hrs left', received)).toBe(received + 48 * 3600 * 1000);
  });

  it('ignores impossible dates and unrelated words', () => {
    expect(parseExpiry('valid till 31 Feb', received)).toBeNull();
    expect(parseExpiry('We are still open on 25/12', received)).toBeNull();
    expect(parseExpiry('on spends above 2000', received)).toBeNull();
  });
});
