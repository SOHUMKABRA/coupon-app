import * as Clipboard from 'expo-clipboard';
import { Linking, ToastAndroid } from 'react-native';

import OfferCapture from '../../modules/offer-capture';

import type { Merchant } from '@/core/types';

/**
 * Opens a merchant link in the merchant's own app when it is installed (falling back to the
 * app's home screen if it can't handle the link), otherwise in the browser.
 */
export async function openMerchant(url: string, merchant: Merchant | null, installedPackages: Set<string>): Promise<void> {
  // Force the merchant's app only for the merchant's own links; short links (fkrt.it, bit.ly…) go to the
  // browser, which redirects and hands over to the app itself.
  const ownLink = merchant != null && sameSite(url, merchant.website);
  const pkg = ownLink ? (merchant.packages.find((p) => installedPackages.has(p)) ?? null) : null;
  try {
    if (OfferCapture) {
      const opened = await OfferCapture.openUrl(url, pkg);
      if (opened) return;
    }
    await Linking.openURL(url);
  } catch {
    ToastAndroid.show('Could not open the link', ToastAndroid.SHORT);
  }
}

function rootDomain(url: string): string | null {
  const m = url.match(/^https?:\/\/([^/?#]+)/i);
  if (!m) return null;
  const parts = m[1].toLowerCase().split('.');
  // amazon.in, myntra.com, dominos.co.in → keep the registrable part
  const tail = parts.slice(-2).join('.');
  return ['co.in', 'org.in', 'net.in'].includes(tail) ? parts.slice(-3).join('.') : tail;
}

export function sameSite(url: string, website: string): boolean {
  const a = rootDomain(url);
  return a != null && a === rootDomain(website);
}

export async function copyCode(code: string): Promise<void> {
  await Clipboard.setStringAsync(code);
  ToastAndroid.show(`Copied ${code}`, ToastAndroid.SHORT);
}

/** Copies the coupon code (if any) and jumps to the merchant: the "redeem" action. */
export async function redeem(code: string | null, url: string, merchant: Merchant | null, installedPackages: Set<string>): Promise<void> {
  if (code) await copyCode(code);
  await openMerchant(url, merchant, installedPackages);
}
