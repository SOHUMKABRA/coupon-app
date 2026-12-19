import Constants from 'expo-constants';
import type { SQLiteDatabase } from 'expo-sqlite';

import { bundledCatalog, parseRemoteCatalog } from '@/core/catalog';
import type { Catalog } from '@/core/types';
import { getSetting, setSetting } from '@/db/repo';

/**
 * The catalog (merchants, categories, banks, public card offers) is not user data, so it can be
 * refreshed from a static JSON file. Only a GET of that file is made; nothing about the user is sent.
 */

const KEY = 'catalog_json';

const configuredUrl: unknown = Constants.expoConfig?.extra?.catalogUrl;
export const catalogUrl: string | null = typeof configuredUrl === 'string' && configuredUrl ? configuredUrl : null;

export async function loadStoredCatalog(db: SQLiteDatabase): Promise<Catalog> {
  const raw = await getSetting(db, KEY);
  if (!raw) return bundledCatalog;
  try {
    return parseRemoteCatalog(JSON.parse(raw)) ?? bundledCatalog;
  } catch {
    return bundledCatalog;
  }
}

export type CatalogUpdateResult = 'updated' | 'unchanged' | 'not-configured' | 'failed';

export async function updateCatalog(db: SQLiteDatabase, current: Catalog): Promise<{ result: CatalogUpdateResult; catalog: Catalog }> {
  if (!catalogUrl) return { result: 'not-configured', catalog: current };
  try {
    const res = await fetch(catalogUrl, { headers: { Accept: 'application/json' } });
    if (!res.ok) return { result: 'failed', catalog: current };
    const parsed = parseRemoteCatalog(await res.json());
    if (!parsed) return { result: 'failed', catalog: current };
    if (parsed.version === current.version) return { result: 'unchanged', catalog: current };
    await setSetting(db, KEY, JSON.stringify(parsed));
    return { result: 'updated', catalog: parsed };
  } catch {
    return { result: 'failed', catalog: current };
  }
}
