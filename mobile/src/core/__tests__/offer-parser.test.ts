import { bundledCatalog, indexCatalog } from '@/core/catalog';
import { extractCode, extractDiscount, isOtpMessage, parseOffer } from '@/core/parser/offer-parser';

const index = indexCatalog(bundledCatalog);
// 17 Dec 2026, 10:00 local time
const received = new Date(2026, 11, 17, 10, 0, 0).getTime();
const endOf = (y: number, m: number, d: number) => new Date(y, m, d, 23, 59, 59, 999).getTime();

describe('parseOffer – merchant coupons', () => {
  it('reads a Myntra promo SMS', () => {
    const r = parseOffer(
      {
        text: 'Myntra: Flat Rs.200 off on orders above Rs.999. Use code MYNSAVE200. Valid till 31st Dec. T&C',
        sender: 'VM-MYNTRA-P',
        receivedAt: received,
      },
      index,
    );
    expect(r?.cardOffer).toBeNull();
    expect(r?.coupon).toMatchObject({
      merchantId: 'myntra',
      code: 'MYNSAVE200',
      title: 'Flat ₹200 off',
      discount: { kind: 'flat', value: 200, minOrder: 999, cashback: false },
      expiresAt: endOf(2026, 11, 31),
    });
  });

  it('reads a percentage offer with a cap and "ends tonight"', () => {
    const r = parseOffer(
      { text: 'Get 50% OFF up to Rs.150 on your next Swiggy order! Use code SWIGGY50. Offer ends tonight.', receivedAt: received },
      index,
    );
    expect(r?.coupon).toMatchObject({
      merchantId: 'swiggy',
      code: 'SWIGGY50',
      discount: { kind: 'percent', value: 50, maxDiscount: 150 },
      expiresAt: endOf(2026, 11, 17),
    });
    expect(r?.coupon?.title).toBe('50% off up to ₹150');
  });

  it('prefers the merchant named in the text over the payments app that sent it', () => {
    const r = parseOffer(
      {
        title: 'Cashback offer',
        text: 'Get ₹50 cashback on Zomato orders above ₹199 when you pay with PhonePe UPI',
        sender: 'com.phonepe.app',
        receivedAt: received,
      },
      index,
    );
    expect(r?.coupon).toMatchObject({
      merchantId: 'zomato',
      code: null,
      sourceApp: 'com.phonepe.app',
      discount: { kind: 'flat', value: 50, minOrder: 199, cashback: true },
    });
  });

  it('falls back to the sending app as the merchant', () => {
    const r = parseOffer(
      { title: 'Lenskart', text: 'Buy 1 Get 1 free on eyeglasses! Use code BOGO2026', sender: 'com.lenskart.app', receivedAt: received },
      index,
    );
    expect(r?.coupon).toMatchObject({ merchantId: 'lenskart', code: 'BOGO2026' });
  });

  it('keeps a code even inside an order-update notification', () => {
    const r = parseOffer(
      { text: 'Your order has been delivered! Use code NEXT100 for ₹100 off on your next order', sender: 'com.myntra.android', receivedAt: received },
      index,
    );
    expect(r?.coupon).toMatchObject({ merchantId: 'myntra', code: 'NEXT100', discount: { kind: 'flat', value: 100 } });
  });

  it('extracts links', () => {
    const r = parseOffer({ text: 'Flipkart sale: extra 10% off on shoes. Shop now https://fkrt.it/abc123.', receivedAt: received }, index);
    expect(r?.coupon?.link).toBe('https://fkrt.it/abc123');
  });
});

describe('parseOffer – card offers', () => {
  it('reads an HDFC Bank card offer SMS', () => {
    const r = parseOffer(
      {
        text: 'HDFC Bank: Enjoy 10% instant discount up to Rs 1,500 on Myntra with HDFC Bank Credit Cards. Min txn Rs 3,000. Valid till 25/12/2026. T&C apply',
        sender: 'JD-HDFCBK-S',
        receivedAt: received,
      },
      index,
    );
    expect(r?.coupon).toBeNull();
    expect(r?.cardOffer).toMatchObject({
      bankId: 'hdfc',
      cardType: 'credit',
      merchantIds: ['myntra'],
      discount: { kind: 'percent', value: 10, maxDiscount: 1500, minOrder: 3000 },
      validUntil: endOf(2026, 11, 25),
    });
  });

  it('does not treat a "never share your OTP" footer as an OTP message', () => {
    const r = parseOffer(
      {
        text: 'ICICI Bank: Get 5% cashback on Amazon with your Amazon Pay ICICI Credit Card. Never share your OTP with anyone.',
        sender: 'AX-ICICIB',
        receivedAt: received,
      },
      index,
    );
    expect(r?.cardOffer).toMatchObject({
      bankId: 'icici',
      cardIds: ['icici-amazon-pay'],
      merchantIds: ['amazon'],
      discount: { kind: 'percent', value: 5, cashback: true },
    });
  });

  it('splits a merchant coupon and a bank offer from one message', () => {
    const r = parseOffer(
      { text: 'AJIO: Use code AJIO300 for ₹300 off on ₹1499. Extra 10% off with Kotak credit cards. Ends 20 Dec', receivedAt: received },
      index,
    );
    expect(r?.coupon).toMatchObject({ merchantId: 'ajio', code: 'AJIO300', discount: { kind: 'flat', value: 300 } });
    expect(r?.cardOffer).toMatchObject({ bankId: 'kotak', cardType: 'credit', merchantIds: ['ajio'], discount: { kind: 'percent', value: 10 } });
    expect(r?.cardOffer?.validUntil).toBe(endOf(2026, 11, 20));
  });

  it('handles network-wide offers (any bank)', () => {
    const r = parseOffer({ text: 'Flat ₹100 off on BookMyShow with RuPay credit cards', receivedAt: received }, index);
    expect(r?.cardOffer).toMatchObject({ bankId: '*', networks: ['rupay'], merchantIds: ['bookmyshow'] });
  });

  it('uses categories when no merchant is named', () => {
    const r = parseOffer({ text: 'SBI Card: Get 10% off on flights and hotels with SBI Credit Card', sender: 'VM-SBICRD', receivedAt: received }, index);
    expect(r?.cardOffer).toMatchObject({ bankId: 'sbi', merchantIds: [], categoryIds: ['travel'] });
  });
});

describe('parseOffer – messages that must be ignored', () => {
  it.each([
    ['OTP', '123456 is your OTP for login to Amazon. Do not share. Get 10% off'],
    ['OTP keyword first', 'Your one time password is 4821 for Flipkart. Use code FLIP10 for 10% off'],
    ['bank debit', 'Rs 1,250.00 debited from A/c XX1234 on 17-12-26 to AMAZON. Avl Bal Rs 5,000'],
    ['card spend', 'Spent Rs.499 on HDFC Bank Card xx4321 at SWIGGY on 2026-12-17'],
    ['order update', 'Your Myntra order has been delivered'],
    ['plain chat', 'See you at 6pm'],
  ])('%s', (_label, text) => {
    expect(parseOffer({ text, receivedAt: received }, index)).toBeNull();
  });
});

describe('field extractors', () => {
  it('never returns bank or merchant names as codes', () => {
    const reserved = new Set(['HDFC', 'HDFCBANK']);
    expect(extractCode('Use HDFC card to pay', reserved)).toBeNull();
    expect(extractCode('Pay via card. Coupon code is FIRST50', reserved)).toBe('FIRST50');
    expect(extractCode('Apply code at checkout', reserved)).toBeNull();
  });

  it('parses discount figures', () => {
    expect(extractDiscount('Get up to ₹500 cashback')).toMatchObject({ kind: 'flat', value: 500, cashback: true });
    expect(extractDiscount('Flat 40% off')).toMatchObject({ kind: 'percent', value: 40, maxDiscount: null });
    expect(extractDiscount('Save ₹1.5k on orders above ₹5000')).toMatchObject({ kind: 'flat', value: 1500, minOrder: 5000 });
  });

  it('detects OTPs', () => {
    expect(isOtpMessage('Your OTP is 778899')).toBe(true);
    expect(isOtpMessage('Never share OTP. Get 10% off upto ₹1500')).toBe(false);
  });
});

describe('sender handling', () => {
  it('does not treat unknown Android packages as SMS headers', () => {
    const r = parseOffer({ text: 'Flat ₹100 off. Use code GMAIL100', sender: 'com.google.android.gm', receivedAt: received }, index);
    expect(r?.coupon?.merchantId).toBeNull();
  });
});
