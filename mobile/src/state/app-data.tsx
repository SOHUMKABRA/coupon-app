import Constants from 'expo-constants';
import { useSQLiteContext } from 'expo-sqlite';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { bundledCatalog, indexCatalog, type CatalogIndex } from '@/core/catalog';
import type { CardOffer, Catalog, Coupon, UserCard } from '@/core/types';
import * as repo from '@/db/repo';
import {
  getInstalledPackages,
  isNotificationAccessGranted,
  isSmsPermissionGranted,
  syncCapturedOffers,
  type SyncReport,
} from '@/services/capture';
import { loadStoredCatalog, updateCatalog, type CatalogUpdateResult } from '@/services/catalog-update';

export const smsEnabled: boolean = Constants.expoConfig?.extra?.smsEnabled === true;

interface AppData {
  ready: boolean;
  index: CatalogIndex;
  coupons: Coupon[];
  cards: UserCard[];
  /** Captured on this device (SMS / notifications / manual). */
  capturedCardOffers: CardOffer[];
  /** Captured + catalog offers (catalog demo offers only when enabled). */
  allCardOffers: CardOffer[];
  installedPackages: Set<string>;
  showDemoOffers: boolean;
  notificationAccess: boolean;
  smsGranted: boolean;
  lastSync: number | null;
  syncing: boolean;

  reload(): Promise<void>;
  sync(): Promise<SyncReport | null>;
  refreshDeviceState(): void;
  addCoupon(c: repo.NewCoupon): Promise<boolean>;
  addCardOffer(o: repo.NewCardOffer): Promise<boolean>;
  setRedeemed(id: string, redeemed: boolean): Promise<void>;
  removeCoupon(id: string): Promise<void>;
  removeCardOffer(id: string): Promise<void>;
  addCard(c: repo.NewCard): Promise<void>;
  removeCard(id: string): Promise<void>;
  setShowDemoOffers(v: boolean): Promise<void>;
  refreshCatalog(): Promise<CatalogUpdateResult>;
  wipe(): Promise<void>;
}

const Ctx = createContext<AppData | null>(null);

export function AppDataProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const [ready, setReady] = useState(false);
  const [catalog, setCatalog] = useState<Catalog>(bundledCatalog);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [cards, setCards] = useState<UserCard[]>([]);
  const [capturedCardOffers, setCapturedCardOffers] = useState<CardOffer[]>([]);
  const [installedPackages, setInstalledPackages] = useState<Set<string>>(new Set());
  const [showDemoOffers, setShowDemo] = useState(__DEV__);
  const [notificationAccess, setNotificationAccess] = useState(false);
  const [smsGranted, setSmsGranted] = useState(false);
  const [lastSync, setLastSync] = useState<number | null>(null);
  const [syncing, setSyncing] = useState(false);
  const syncInFlight = useRef<Promise<SyncReport | null> | null>(null);

  const index = useMemo(() => indexCatalog(catalog), [catalog]);

  const reload = useCallback(async () => {
    const [c, k, o, demo, last] = await Promise.all([
      repo.listCoupons(db),
      repo.listCards(db),
      repo.listCapturedCardOffers(db),
      repo.getSetting(db, 'show_demo_offers'),
      repo.getSetting(db, 'last_sync'),
    ]);
    setCoupons(c);
    setCards(k);
    setCapturedCardOffers(o);
    if (demo != null) setShowDemo(demo === '1');
    setLastSync(last ? Number(last) : null);
  }, [db]);

  const refreshDeviceState = useCallback(() => {
    setInstalledPackages(getInstalledPackages(index.allPackages));
    setNotificationAccess(isNotificationAccessGranted());
    setSmsGranted(smsEnabled && isSmsPermissionGranted());
  }, [index]);

  const sync = useCallback(async () => {
    // Coalesce overlapping requests (app resume + pull-to-refresh at the same time).
    if (syncInFlight.current) return syncInFlight.current;
    const run = (async () => {
      setSyncing(true);
      try {
        const report = await syncCapturedOffers(db, index, smsEnabled);
        await reload();
        return report;
      } catch (e) {
        console.warn('Sync failed', e);
        return null;
      } finally {
        setSyncing(false);
        syncInFlight.current = null;
      }
    })();
    syncInFlight.current = run;
    return run;
  }, [db, index, reload]);

  // Initial load: stored catalog → lists → device state → capture sync.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const stored = await loadStoredCatalog(db);
      if (cancelled) return;
      setCatalog(stored);
      await reload();
      if (!cancelled) setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [db, reload]);

  useEffect(() => {
    if (!ready) return;
    // Reads permission / installed-app state from Android once the data is loaded: an external system, so setState here is intended.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refreshDeviceState();
    void sync();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refreshDeviceState();
        void sync();
      }
    });
    return () => sub.remove();
    // Re-run only when the catalog (and so the index) changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, index]);

  const allCardOffers = useMemo(
    () => [...capturedCardOffers, ...catalog.cardOffers.filter((o) => showDemoOffers || !o.sample)],
    [capturedCardOffers, catalog.cardOffers, showDemoOffers],
  );

  const value: AppData = {
    ready,
    index,
    coupons,
    cards,
    capturedCardOffers,
    allCardOffers,
    installedPackages,
    showDemoOffers,
    notificationAccess,
    smsGranted,
    lastSync,
    syncing,
    reload,
    sync,
    refreshDeviceState,
    async addCoupon(c) {
      const added = await repo.insertCoupon(db, c);
      await reload();
      return added;
    },
    async addCardOffer(o) {
      const added = await repo.insertCardOffer(db, o);
      await reload();
      return added;
    },
    async setRedeemed(id, redeemed) {
      await repo.setCouponRedeemed(db, id, redeemed);
      await reload();
    },
    async removeCoupon(id) {
      await repo.deleteCoupon(db, id);
      await reload();
    },
    async removeCardOffer(id) {
      await repo.deleteCardOffer(db, id);
      await reload();
    },
    async addCard(c) {
      await repo.insertCard(db, c);
      await reload();
    },
    async removeCard(id) {
      await repo.deleteCard(db, id);
      await reload();
    },
    async setShowDemoOffers(v) {
      await repo.setSetting(db, 'show_demo_offers', v ? '1' : '0');
      setShowDemo(v);
    },
    async refreshCatalog() {
      const { result, catalog: next } = await updateCatalog(db, catalog);
      if (result === 'updated') setCatalog(next);
      return result;
    },
    async wipe() {
      await repo.wipeAllData(db);
      setCatalog(bundledCatalog);
      await reload();
    },
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAppData(): AppData {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAppData must be used inside AppDataProvider');
  return v;
}
