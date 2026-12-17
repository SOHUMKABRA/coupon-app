import type { SQLiteDatabase } from 'expo-sqlite';

/**
 * On-device database. All user data lives here and never leaves the phone.
 * Migrations are append-only: add a new entry, never edit an old one.
 */
const MIGRATIONS: string[] = [
  // v1
  `
  CREATE TABLE IF NOT EXISTS coupons (
    id TEXT PRIMARY KEY NOT NULL,
    dedupe_key TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    code TEXT,
    merchant_id TEXT,
    merchant_name TEXT,
    discount_kind TEXT NOT NULL,
    discount_value REAL,
    max_discount REAL,
    min_order REAL,
    cashback INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER,
    source TEXT NOT NULL,
    source_app TEXT,
    raw_text TEXT,
    link TEXT,
    redeemed INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_coupons_merchant ON coupons(merchant_id);
  CREATE INDEX IF NOT EXISTS idx_coupons_expires ON coupons(expires_at);

  CREATE TABLE IF NOT EXISTS cards (
    id TEXT PRIMARY KEY NOT NULL,
    bank_id TEXT NOT NULL,
    card_id TEXT,
    network TEXT NOT NULL,
    card_type TEXT NOT NULL,
    label TEXT,
    last4 TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS card_offers (
    id TEXT PRIMARY KEY NOT NULL,
    dedupe_key TEXT NOT NULL UNIQUE,
    bank_id TEXT NOT NULL,
    card_ids TEXT NOT NULL,
    networks TEXT NOT NULL,
    card_type TEXT NOT NULL,
    merchant_ids TEXT NOT NULL,
    category_ids TEXT NOT NULL,
    title TEXT NOT NULL,
    discount_kind TEXT NOT NULL,
    discount_value REAL,
    max_discount REAL,
    min_order REAL,
    cashback INTEGER NOT NULL DEFAULT 0,
    code TEXT,
    valid_until INTEGER,
    source TEXT NOT NULL,
    raw_text TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS kv (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );
  `,
];

export async function migrate(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let version = row?.user_version ?? 0;
  while (version < MIGRATIONS.length) {
    const sql = MIGRATIONS[version];
    await db.withTransactionAsync(async () => {
      await db.execAsync(sql);
    });
    version++;
    // PRAGMA can't be parameterised; `version` is a trusted integer.
    await db.execAsync(`PRAGMA user_version = ${version}`);
  }
}
