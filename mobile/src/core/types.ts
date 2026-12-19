/**
 * Domain types shared by the parser, search engine, database and UI.
 * Everything here is plain data so it can be unit-tested without React Native.
 */

export type CardNetwork = 'visa' | 'mastercard' | 'rupay' | 'amex' | 'diners';
export type CardType = 'credit' | 'debit';

export interface Discount {
  /** 'percent' → value is a percentage; 'flat' → value is rupees; 'unknown' → no figure found. */
  kind: 'percent' | 'flat' | 'unknown';
  value: number | null;
  /** Cap in rupees ("up to ₹150"). */
  maxDiscount: number | null;
  /** Minimum order value in rupees ("on orders above ₹999"). */
  minOrder: number | null;
  /** True when the benefit is paid back later as cashback instead of an instant discount. */
  cashback: boolean;
}

export type CouponSource = 'manual' | 'clipboard' | 'screenshot' | 'share' | 'notification' | 'sms' | 'email';

/** A coupon or offer the user owns for a specific merchant. Stored on-device. */
export interface Coupon {
  id: string;
  title: string;
  code: string | null;
  merchantId: string | null;
  /** Display name when the merchant is not in the catalog. */
  merchantName: string | null;
  discount: Discount;
  /** Epoch milliseconds, end of validity. */
  expiresAt: number | null;
  source: CouponSource;
  /** Android package name (notifications) or SMS sender id the offer came from. */
  sourceApp: string | null;
  rawText: string | null;
  link: string | null;
  redeemed: boolean;
  createdAt: number;
}

export type CardOfferSource = 'catalog' | 'sms' | 'notification' | 'manual' | 'email';

/** A bank or card offer, e.g. "10% off on Myntra with HDFC credit cards". */
export interface CardOffer {
  id: string;
  bankId: string;
  /** Specific card variants; empty means any card of the bank. */
  cardIds: string[];
  /** Restrict to networks; empty means any network. */
  networks: CardNetwork[];
  cardType: CardType | 'any';
  /** Merchants the offer applies to. */
  merchantIds: string[];
  /** Categories the offer applies to (used when merchantIds is empty). */
  categoryIds: string[];
  title: string;
  discount: Discount;
  code: string | null;
  validUntil: number | null;
  source: CardOfferSource;
  /** Demo data bundled with the app, not a real offer. */
  sample?: boolean;
  rawText?: string | null;
}

/** A card the user holds. We never store the full card number, CVV or expiry. */
export interface UserCard {
  id: string;
  bankId: string;
  /** Card variant id from the catalog, or null for "other card of this bank". */
  cardId: string | null;
  network: CardNetwork;
  cardType: CardType;
  /** Optional nickname. */
  label: string | null;
  /** Optional last four digits, used only as a label. */
  last4: string | null;
  createdAt: number;
}

// ---------- Catalog (bundled, can be refreshed from a URL) ----------

export type MerchantKind =
  | 'shopping'
  | 'food'
  | 'grocery'
  | 'travel'
  | 'cabs'
  | 'entertainment'
  | 'health'
  | 'payments';

export interface Merchant {
  id: string;
  name: string;
  kind: MerchantKind;
  /** Android package names used to detect the installed app and open it. */
  packages: string[];
  website: string;
  /** Search URL template. `{q}` → URL-encoded query, `{slug}` → hyphenated query. */
  searchUrl?: string;
  categories: string[];
  /** Lowercase names used to recognise the merchant inside message text. */
  aliases: string[];
  /** Known SMS sender header cores (e.g. "MYNTRA" from "VM-MYNTRA-P"). */
  smsHeaders?: string[];
}

export interface Category {
  id: string;
  name: string;
  /** Lowercase search keywords; multi-word phrases are allowed. */
  keywords: string[];
}

export interface BankCard {
  id: string;
  name: string;
  type: CardType;
}

export interface Bank {
  id: string;
  name: string;
  aliases: string[];
  smsHeaders?: string[];
  cards: BankCard[];
}

export interface Catalog {
  version: string;
  merchants: Merchant[];
  categories: Category[];
  banks: Bank[];
  cardOffers: CardOffer[];
}
