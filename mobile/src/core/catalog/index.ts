import type { Bank, CardOffer, Catalog, Category, Merchant } from '@/core/types';

import banks from './data/banks.json';
import categories from './data/categories.json';
import merchants from './data/merchants.json';
import sampleCardOffers from './data/sample-card-offers.json';

/** Catalog shipped inside the app. A newer one can be downloaded (see services/catalog-update). */
export const bundledCatalog: Catalog = {
  version: 'bundled-1',
  merchants: merchants as Merchant[],
  categories: categories as Category[],
  banks: banks as Bank[],
  cardOffers: sampleCardOffers as CardOffer[],
};

/** Precomputed lookups so hot paths (parser, search) stay O(1). */
export interface CatalogIndex {
  catalog: Catalog;
  merchantById: Map<string, Merchant>;
  merchantByPackage: Map<string, Merchant>;
  categoryById: Map<string, Category>;
  bankById: Map<string, Bank>;
  /** All Android package names worth detecting, for the installed-apps check. */
  allPackages: string[];
}

export function indexCatalog(catalog: Catalog): CatalogIndex {
  const merchantById = new Map<string, Merchant>();
  const merchantByPackage = new Map<string, Merchant>();
  for (const m of catalog.merchants) {
    merchantById.set(m.id, m);
    for (const p of m.packages) merchantByPackage.set(p, m);
  }
  return {
    catalog,
    merchantById,
    merchantByPackage,
    categoryById: new Map(catalog.categories.map((c) => [c.id, c])),
    bankById: new Map(catalog.banks.map((b) => [b.id, b])),
    allPackages: [...merchantByPackage.keys()],
  };
}

/**
 * Validates a downloaded catalog just enough to avoid crashing on bad data.
 * Returns null when the payload is unusable.
 */
export function parseRemoteCatalog(payload: unknown): Catalog | null {
  if (!payload || typeof payload !== 'object') return null;
  const p = payload as Partial<Catalog>;
  if (typeof p.version !== 'string') return null;
  if (!Array.isArray(p.merchants) || !Array.isArray(p.categories) || !Array.isArray(p.banks)) return null;
  const okMerchant = (m: Merchant) =>
    typeof m?.id === 'string' && typeof m.name === 'string' && Array.isArray(m.packages) && Array.isArray(m.categories) && Array.isArray(m.aliases) && typeof m.website === 'string';
  const okCategory = (c: Category) => typeof c?.id === 'string' && Array.isArray(c.keywords);
  const okBank = (b: Bank) => typeof b?.id === 'string' && Array.isArray(b.aliases) && Array.isArray(b.cards);
  if (!p.merchants.every(okMerchant) || !p.categories.every(okCategory) || !p.banks.every(okBank)) return null;
  const offers = Array.isArray(p.cardOffers) ? p.cardOffers.filter((o) => typeof o?.id === 'string' && typeof o.bankId === 'string' && o.discount) : [];
  return { version: p.version, merchants: p.merchants, categories: p.categories, banks: p.banks, cardOffers: offers };
}
