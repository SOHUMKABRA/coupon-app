import type { SQLiteDatabase } from 'expo-sqlite';
import { PermissionsAndroid, Platform } from 'react-native';

import OfferCapture, { type CapturedMessage, type SharedContent } from '../../modules/offer-capture';

import type { CatalogIndex } from '@/core/catalog';
import { parseOffer } from '@/core/parser/offer-parser';
import { getSetting, insertCardOffer, insertCoupon, setSetting } from '@/db/repo';

/** False in Expo Go / web, where the custom native module isn't compiled in. */
export const nativeCaptureAvailable = OfferCapture != null;

const DAY = 24 * 60 * 60 * 1000;
/** First SMS import looks back this far. */
const FIRST_SMS_LOOKBACK = 90 * DAY;
/** Offers without an expiry older than this are assumed stale. */
const STALE_WITHOUT_EXPIRY = 30 * DAY;

export function getInstalledPackages(candidates: string[]): Set<string> {
  if (!OfferCapture) return new Set();
  try {
    return new Set(OfferCapture.getInstalledPackages(candidates));
  } catch {
    return new Set();
  }
}

export function isNotificationAccessGranted(): boolean {
  try {
    return OfferCapture?.isNotificationAccessGranted() ?? false;
  } catch {
    return false;
  }
}

export async function openNotificationAccessSettings(): Promise<void> {
  await OfferCapture?.openNotificationAccessSettings();
}

/** Opens Android's notification settings for another app (e.g. Myntra), so the user can turn its offers on. */
export async function openAppNotificationSettings(packageName: string): Promise<boolean> {
  try {
    return (await OfferCapture?.openAppNotificationSettings(packageName)) ?? false;
  } catch {
    return false;
  }
}

/** Text or screenshot shared via Android's Share menu, if any is waiting. Consumed once. */
export function consumeSharedContent(): SharedContent | null {
  try {
    return OfferCapture?.consumeSharedContent() ?? null;
  } catch {
    return null;
  }
}

export function isSmsPermissionGranted(): boolean {
  try {
    return OfferCapture?.isSmsPermissionGranted() ?? false;
  } catch {
    return false;
  }
}

export async function requestSmsPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_SMS, {
    title: 'Find offers in your SMS',
    message:
      'CouponVault reads promotional SMS from businesses (like banks and shopping apps) to collect your coupons. ' +
      'Messages from people and OTPs are skipped, and nothing leaves your phone.',
    buttonPositive: 'Allow',
    buttonNegative: 'Not now',
  });
  return result === PermissionsAndroid.RESULTS.GRANTED;
}

export async function recognizeTextInImage(uri: string): Promise<string> {
  if (!OfferCapture) throw new Error('Screenshot reading needs the installed app (not Expo Go).');
  return OfferCapture.recognizeText(uri);
}

export interface IngestReport {
  messages: number;
  couponsAdded: number;
  cardOffersAdded: number;
}

/** Parses captured messages and stores new coupons / card offers. Duplicates are ignored by the DB. */
export async function ingestMessages(
  db: SQLiteDatabase,
  index: CatalogIndex,
  messages: CapturedMessage[],
  now: number = Date.now(),
): Promise<IngestReport> {
  const report: IngestReport = { messages: messages.length, couponsAdded: 0, cardOffersAdded: 0 };
  for (const msg of messages) {
    const parsed = parseOffer({ text: msg.text, title: msg.title, sender: msg.sender, receivedAt: msg.timestamp }, index);
    if (!parsed) continue;

    const { coupon, cardOffer } = parsed;
    if (coupon && isWorthKeeping(coupon.expiresAt, msg.timestamp, now)) {
      if (await insertCoupon(db, { ...coupon, source: msg.source, createdAt: msg.timestamp })) report.couponsAdded++;
    }
    if (cardOffer && isWorthKeeping(cardOffer.validUntil, msg.timestamp, now)) {
      if (await insertCardOffer(db, { ...cardOffer, source: msg.source })) report.cardOffersAdded++;
    }
  }
  return report;
}

function isWorthKeeping(expiresAt: number | null, receivedAt: number, now: number): boolean {
  if (expiresAt != null) return expiresAt >= now;
  return now - receivedAt <= STALE_WITHOUT_EXPIRY;
}

export interface SyncReport extends IngestReport {
  smsRead: boolean;
}

/** Pulls queued notifications and (APK build only) new SMS, then stores the offers found. */
export async function syncCapturedOffers(db: SQLiteDatabase, index: CatalogIndex, smsEnabled: boolean): Promise<SyncReport> {
  const messages: CapturedMessage[] = [];
  if (OfferCapture) {
    try {
      messages.push(...OfferCapture.drainCapturedNotifications());
    } catch (e) {
      console.warn('Could not read captured notifications', e);
    }
  }

  let smsRead = false;
  if (OfferCapture && smsEnabled && isSmsPermissionGranted()) {
    const now = Date.now();
    const last = Number(await getSetting(db, 'sms_last_sync')) || now - FIRST_SMS_LOOKBACK;
    try {
      const sms = await OfferCapture.readSmsInbox(last, 1000);
      messages.push(...sms);
      const newest = sms.reduce((max, m) => Math.max(max, m.timestamp), last);
      await setSetting(db, 'sms_last_sync', String(newest));
      smsRead = true;
    } catch (e) {
      console.warn('Could not read SMS', e);
    }
  }

  const report = await ingestMessages(db, index, messages);
  await setSetting(db, 'last_sync', String(Date.now()));
  return { ...report, smsRead };
}
