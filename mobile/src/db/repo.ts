import type { SQLiteDatabase } from 'expo-sqlite';

import { cardOfferDedupeKey, couponDedupeKey } from '@/core/dedupe';
import { newId } from '@/core/text';
import type { CardNetwork, CardOffer, CardOfferSource, CardType, Coupon, CouponSource, Discount, UserCard } from '@/core/types';

// ---------------------------------------------------------------------------
// Row types (snake_case, as stored)
// ---------------------------------------------------------------------------

interface DiscountColumns {
  discount_kind: string;
  discount_value: number | null;
  max_discount: number | null;
  min_order: number | null;
  cashback: number;
}

interface CouponRow extends DiscountColumns {
  id: string;
  title: string;
  code: string | null;
  merchant_id: string | null;
  merchant_name: string | null;
  expires_at: number | null;
  source: string;
  source_app: string | null;
  raw_text: string | null;
  link: string | null;
  redeemed: number;
  created_at: number;
}

interface CardRow {
  id: string;
  bank_id: string;
  card_id: string | null;
  network: string;
  card_type: string;
  label: string | null;
  last4: string | null;
  created_at: number;
}

interface CardOfferRow extends DiscountColumns {
  id: string;
  bank_id: string;
  card_ids: string;
  networks: string;
  card_type: string;
  merchant_ids: string;
  category_ids: string;
  title: string;
  code: string | null;
  valid_until: number | null;
  source: string;
  raw_text: string | null;
}

function toDiscount(r: DiscountColumns): Discount {
  return {
    kind: r.discount_kind as Discount['kind'],
    value: r.discount_value,
    maxDiscount: r.max_discount,
    minOrder: r.min_order,
    cashback: r.cashback === 1,
  };
}

function jsonArray<T>(s: string): T[] {
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Coupons
// ---------------------------------------------------------------------------

export type NewCoupon = Omit<Coupon, 'id' | 'createdAt' | 'redeemed'> & { createdAt?: number };

export async function listCoupons(db: SQLiteDatabase): Promise<Coupon[]> {
  const rows = await db.getAllAsync<CouponRow>('SELECT * FROM coupons ORDER BY created_at DESC');
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    code: r.code,
    merchantId: r.merchant_id,
    merchantName: r.merchant_name,
    discount: toDiscount(r),
    expiresAt: r.expires_at,
    source: r.source as CouponSource,
    sourceApp: r.source_app,
    rawText: r.raw_text,
    link: r.link,
    redeemed: r.redeemed === 1,
    createdAt: r.created_at,
  }));
}

/** Inserts unless an equivalent coupon already exists. Returns true when a row was added. */
export async function insertCoupon(db: SQLiteDatabase, c: NewCoupon): Promise<boolean> {
  const d = c.discount;
  const res = await db.runAsync(
    `INSERT OR IGNORE INTO coupons
      (id, dedupe_key, title, code, merchant_id, merchant_name, discount_kind, discount_value, max_discount, min_order,
       cashback, expires_at, source, source_app, raw_text, link, redeemed, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    newId(),
    couponDedupeKey(c),
    c.title,
    c.code,
    c.merchantId,
    c.merchantName,
    d.kind,
    d.value,
    d.maxDiscount,
    d.minOrder,
    d.cashback ? 1 : 0,
    c.expiresAt,
    c.source,
    c.sourceApp,
    c.rawText,
    c.link,
    c.createdAt ?? Date.now(),
  );
  return res.changes > 0;
}

export async function setCouponRedeemed(db: SQLiteDatabase, id: string, redeemed: boolean): Promise<void> {
  await db.runAsync('UPDATE coupons SET redeemed = ? WHERE id = ?', redeemed ? 1 : 0, id);
}

export async function deleteCoupon(db: SQLiteDatabase, id: string): Promise<void> {
  await db.runAsync('DELETE FROM coupons WHERE id = ?', id);
}

export async function deleteExpiredCoupons(db: SQLiteDatabase, olderThan: number): Promise<number> {
  const res = await db.runAsync('DELETE FROM coupons WHERE expires_at IS NOT NULL AND expires_at < ?', olderThan);
  return res.changes;
}

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------

export type NewCard = Omit<UserCard, 'id' | 'createdAt'>;

export async function listCards(db: SQLiteDatabase): Promise<UserCard[]> {
  const rows = await db.getAllAsync<CardRow>('SELECT * FROM cards ORDER BY created_at ASC');
  return rows.map((r) => ({
    id: r.id,
    bankId: r.bank_id,
    cardId: r.card_id,
    network: r.network as CardNetwork,
    cardType: r.card_type as CardType,
    label: r.label,
    last4: r.last4,
    createdAt: r.created_at,
  }));
}

export async function insertCard(db: SQLiteDatabase, c: NewCard): Promise<void> {
  if (c.last4 != null && !/^\d{4}$/.test(c.last4)) throw new Error('last4 must be exactly four digits');
  await db.runAsync(
    'INSERT INTO cards (id, bank_id, card_id, network, card_type, label, last4, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    newId(),
    c.bankId,
    c.cardId,
    c.network,
    c.cardType,
    c.label,
    c.last4,
    Date.now(),
  );
}

export async function deleteCard(db: SQLiteDatabase, id: string): Promise<void> {
  await db.runAsync('DELETE FROM cards WHERE id = ?', id);
}

// ---------------------------------------------------------------------------
// Card offers captured on the device (catalog offers are not stored here)
// ---------------------------------------------------------------------------

export type NewCardOffer = Omit<CardOffer, 'id'>;

export async function listCapturedCardOffers(db: SQLiteDatabase): Promise<CardOffer[]> {
  const rows = await db.getAllAsync<CardOfferRow>('SELECT * FROM card_offers ORDER BY created_at DESC');
  return rows.map((r) => ({
    id: r.id,
    bankId: r.bank_id,
    cardIds: jsonArray<string>(r.card_ids),
    networks: jsonArray<CardNetwork>(r.networks),
    cardType: r.card_type as CardType | 'any',
    merchantIds: jsonArray<string>(r.merchant_ids),
    categoryIds: jsonArray<string>(r.category_ids),
    title: r.title,
    discount: toDiscount(r),
    code: r.code,
    validUntil: r.valid_until,
    source: r.source as CardOfferSource,
    rawText: r.raw_text,
  }));
}

export async function insertCardOffer(db: SQLiteDatabase, o: NewCardOffer): Promise<boolean> {
  const d = o.discount;
  const res = await db.runAsync(
    `INSERT OR IGNORE INTO card_offers
      (id, dedupe_key, bank_id, card_ids, networks, card_type, merchant_ids, category_ids, title, discount_kind,
       discount_value, max_discount, min_order, cashback, code, valid_until, source, raw_text, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    newId(),
    cardOfferDedupeKey(o),
    o.bankId,
    JSON.stringify(o.cardIds),
    JSON.stringify(o.networks),
    o.cardType,
    JSON.stringify(o.merchantIds),
    JSON.stringify(o.categoryIds),
    o.title,
    d.kind,
    d.value,
    d.maxDiscount,
    d.minOrder,
    d.cashback ? 1 : 0,
    o.code,
    o.validUntil,
    o.source,
    o.rawText ?? null,
    Date.now(),
  );
  return res.changes > 0;
}

export async function deleteCardOffer(db: SQLiteDatabase, id: string): Promise<void> {
  await db.runAsync('DELETE FROM card_offers WHERE id = ?', id);
}

// ---------------------------------------------------------------------------
// Key/value settings
// ---------------------------------------------------------------------------

export async function getSetting(db: SQLiteDatabase, key: string): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM kv WHERE key = ?', key);
  return row?.value ?? null;
}

export async function setSetting(db: SQLiteDatabase, key: string, value: string): Promise<void> {
  await db.runAsync('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
}

export async function wipeAllData(db: SQLiteDatabase): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.execAsync('DELETE FROM coupons; DELETE FROM cards; DELETE FROM card_offers; DELETE FROM kv;');
  });
}
