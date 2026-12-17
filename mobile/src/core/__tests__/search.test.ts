import { bundledCatalog, indexCatalog } from '@/core/catalog';
import { couponDedupeKey } from '@/core/dedupe';
import { describeDiscount, formatRupees } from '@/core/format';
import { estimateStackedSaving } from '@/core/search/savings';
import { buildRedirectUrl, matchCategories, qualifyingCards, search } from '@/core/search/search';
import type { Coupon, Discount, UserCard } from '@/core/types';

const index = indexCatalog(bundledCatalog);
const now = new Date(2026, 11, 17).getTime();
const DAY = 86400000;

const disc = (p: Partial<Discount>): Discount => ({ kind: 'unknown', value: null, maxDiscount: null, minOrder: null, cashback: false, ...p });

function coupon(id: string, p: Partial<Coupon>): Coupon {
  return {
    id,
    title: id,
    code: null,
    merchantId: null,
    merchantName: null,
    discount: disc({}),
    expiresAt: null,
    source: 'manual',
    sourceApp: null,
    rawText: null,
    link: null,
    redeemed: false,
    createdAt: now,
    ...p,
  };
}

const hdfcVisa: UserCard = { id: 'k1', bankId: 'hdfc', cardId: 'hdfc-millennia', network: 'visa', cardType: 'credit', label: null, last4: '1234', createdAt: now };

const coupons: Coupon[] = [
  coupon('myn', { merchantId: 'myntra', code: 'MYN200', discount: disc({ kind: 'flat', value: 200, minOrder: 999 }) }),
  coupon('lk', { merchantId: 'lenskart', code: 'LK15', discount: disc({ kind: 'percent', value: 15, maxDiscount: 500 }) }),
  coupon('ajio-expired', { merchantId: 'ajio', code: 'OLD', discount: disc({ kind: 'flat', value: 999 }), expiresAt: now - DAY }),
  coupon('flip-used', { merchantId: 'flipkart', code: 'USED', discount: disc({ kind: 'flat', value: 999 }), redeemed: true }),
  coupon('mystery', { merchantName: 'Local optician', rawText: 'Get 20% off on sunglasses at our store', discount: disc({ kind: 'percent', value: 20 }) }),
];

const ctx = {
  index,
  coupons,
  cardOffers: bundledCatalog.cardOffers,
  cards: [hdfcVisa],
  installedPackages: new Set(['com.lenskart.app']),
  now,
};

describe('search', () => {
  it('maps "sunglasses" to eyewear merchants and ranks by estimated saving', () => {
    const r = search('sunglasses', ctx, 3000);
    expect(r.categories.map((c) => c.id)).toEqual(['eyewear']);

    const [first, second] = r.merchants;
    // Myntra: ₹200 coupon, then HDFC 10% on the remaining ₹2,800 = ₹280 → ₹480
    expect(first.merchant.id).toBe('myntra');
    expect(first.best.saving).toBe(480);
    expect(first.best.cardOffer?.cards.map((c) => c.id)).toEqual(['k1']);
    // Lenskart: 15% of ₹3,000 = ₹450 (the RuPay-only card offer doesn't apply to a Visa card)
    expect(second.merchant.id).toBe('lenskart');
    expect(second.best.saving).toBe(450);
    expect(second.installed).toBe(true);
    expect(second.cardOffers).toHaveLength(0);
  });

  it('drops expired and redeemed coupons', () => {
    const r = search('sunglasses', ctx);
    const ids = r.merchants.flatMap((m) => m.coupons.map((c) => c.coupon.id));
    expect(ids).not.toContain('ajio-expired');
    expect(ids).not.toContain('flip-used');
  });

  it('surfaces unknown-merchant coupons that mention the query', () => {
    expect(search('sunglasses', ctx).textMatches.map((c) => c.id)).toEqual(['mystery']);
  });

  it('finds merchants typed by name', () => {
    const r = search('myntra', ctx);
    expect(r.namedMerchants.map((m) => m.id)).toEqual(['myntra']);
    expect(r.merchants[0].merchant.id).toBe('myntra');
  });

  it('matches store names as whole words only', () => {
    expect(search('cola', ctx).namedMerchants.map((m) => m.id)).not.toContain('ola');
    expect(search('credit card', ctx).namedMerchants.map((m) => m.id)).not.toContain('cred');
    expect(search('myn', ctx).namedMerchants.map((m) => m.id)).toEqual(['myntra']);
    expect(search('ola ride', ctx).namedMerchants.map((m) => m.id)).toEqual(['ola']);
  });

  it('understands plurals, multi-word keywords and partial typing', () => {
    expect(matchCategories('running shoes', index).map((c) => c.id)).toContain('footwear');
    expect(matchCategories('washing machine', index).map((c) => c.id)).toContain('appliances');
    expect(matchCategories('sungl', index).map((c) => c.id)).toContain('eyewear');
    expect(matchCategories('flights to goa', index).map((c) => c.id)).toContain('travel');
  });
});

describe('card matching', () => {
  it('respects bank, variant, network and card type', () => {
    const offer = bundledCatalog.cardOffers.find((o) => o.id === 'sample-icici-amazon')!;
    const icici: UserCard = { ...hdfcVisa, id: 'k2', bankId: 'icici', cardId: 'icici-coral' };
    const iciciAmazon: UserCard = { ...icici, id: 'k3', cardId: 'icici-amazon-pay' };
    expect(qualifyingCards(offer, [hdfcVisa, icici, iciciAmazon]).map((c) => c.id)).toEqual(['k3']);
  });
});

describe('helpers', () => {
  it('builds merchant search links', () => {
    const myntra = index.merchantById.get('myntra')!;
    const amazon = index.merchantById.get('amazon')!;
    const lenskart = index.merchantById.get('lenskart')!;
    expect(buildRedirectUrl(myntra, 'Sun Glasses')).toBe('https://www.myntra.com/sun-glasses');
    expect(buildRedirectUrl(amazon, 'sun glasses')).toBe('https://www.amazon.in/s?k=sun%20glasses');
    expect(buildRedirectUrl(lenskart, 'sunglasses')).toBe('https://www.lenskart.com');
  });

  it('stacks coupon then card offer', () => {
    expect(estimateStackedSaving(disc({ kind: 'flat', value: 200 }), disc({ kind: 'percent', value: 10, maxDiscount: 100 }), 3000)).toBe(300);
    expect(estimateStackedSaving(disc({ kind: 'flat', value: 200, minOrder: 5000 }), null, 3000)).toBe(0);
  });

  it('formats rupees the Indian way', () => {
    expect(formatRupees(150000)).toBe('₹1,50,000');
    expect(formatRupees(999)).toBe('₹999');
    expect(describeDiscount(disc({ kind: 'percent', value: 10, maxDiscount: 1500 }))).toBe('10% off up to ₹1,500');
  });

  it('dedupes the same offer from SMS and notification', () => {
    const a = coupon('a', { merchantId: 'myntra', code: 'X1', discount: disc({ kind: 'flat', value: 200 }), sourceApp: 'VM-MYNTRA' });
    const b = { ...a, id: 'b', sourceApp: 'com.myntra.android', rawText: 'different wording' };
    expect(couponDedupeKey(a)).toBe(couponDedupeKey(b));
  });
});
