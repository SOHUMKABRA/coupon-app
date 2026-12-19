import { refreshAsync, TokenResponse } from 'expo-auth-session';
import { discovery } from 'expo-auth-session/providers/google';
import * as SecureStore from 'expo-secure-store';
import type { SQLiteDatabase } from 'expo-sqlite';

import type { CapturedMessage } from '../../modules/offer-capture';

import type { CatalogIndex } from '@/core/catalog';
import { extractEmailText, gmailQuery, type GmailPart } from '@/core/email';
import { ingestMessages, type IngestReport } from '@/services/capture';
import { getSetting, setSetting } from '@/db/repo';

/**
 * Optional Gmail import. The phone talks straight to Google's Gmail API with the
 * user's own sign-in; mail is parsed on the device and nothing is sent anywhere else.
 * Off (and hidden) until a Google OAuth client id is configured at build time.
 */
export const GMAIL_CLIENT_ID: string = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID ?? '';
export const GMAIL_SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/gmail.readonly'];

const TOKENS_KEY = 'gmail_tokens';
const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me';
/** At most this many emails are read per import. */
const MAX_MESSAGES = 100;

interface StoredTokens {
  accessToken: string;
  refreshToken: string | null;
  /** Epoch seconds, as issued by expo-auth-session. */
  issuedAt: number;
  expiresIn: number | null;
  email: string | null;
}

async function loadTokens(): Promise<StoredTokens | null> {
  try {
    const raw = await SecureStore.getItemAsync(TOKENS_KEY);
    return raw ? (JSON.parse(raw) as StoredTokens) : null;
  } catch {
    return null;
  }
}

async function saveTokens(t: StoredTokens): Promise<void> {
  await SecureStore.setItemAsync(TOKENS_KEY, JSON.stringify(t));
}

/** The connected address, or null when Gmail isn't connected. */
export async function getGmailAccount(): Promise<string | null> {
  const t = await loadTokens();
  return t ? (t.email ?? 'Connected') : null;
}

/** Stores the sign-in result and looks up the account's address. Returns that address. */
export async function connectGmail(auth: TokenResponse): Promise<string | null> {
  let email: string | null = null;
  try {
    const res = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${auth.accessToken}` },
    });
    if (res.ok) email = ((await res.json()) as { email?: string }).email ?? null;
  } catch {
    // The address is cosmetic; the connection still works without it.
  }
  await saveTokens({
    accessToken: auth.accessToken,
    refreshToken: auth.refreshToken ?? null,
    issuedAt: auth.issuedAt,
    expiresIn: auth.expiresIn ?? null,
    email,
  });
  return email;
}

/** Tells Google to revoke the app's access, then forgets the tokens. */
export async function disconnectGmail(): Promise<void> {
  const t = await loadTokens();
  await SecureStore.deleteItemAsync(TOKENS_KEY);
  const token = t?.refreshToken ?? t?.accessToken;
  if (!token) return;
  try {
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: 'POST' });
  } catch {
    // Offline is fine: the stored tokens are gone, and the user can also revoke in their Google account.
  }
}

/** A working access token, refreshed when stale; null when not connected or refresh fails. */
async function getFreshAccessToken(): Promise<string | null> {
  const t = await loadTokens();
  if (!t) return null;
  const freshUntil = (t.issuedAt + (t.expiresIn ?? 3600) - 120) * 1000;
  if (Date.now() < freshUntil) return t.accessToken;
  if (!t.refreshToken || !GMAIL_CLIENT_ID) return null;
  try {
    const next = await refreshAsync({ clientId: GMAIL_CLIENT_ID, refreshToken: t.refreshToken }, discovery);
    await saveTokens({
      ...t,
      accessToken: next.accessToken,
      refreshToken: next.refreshToken ?? t.refreshToken,
      issuedAt: next.issuedAt,
      expiresIn: next.expiresIn ?? t.expiresIn,
    });
    return next.accessToken;
  } catch (e) {
    console.warn('Gmail token refresh failed', e);
    return null;
  }
}

interface GmailMessage {
  id: string;
  internalDate?: string;
  payload?: GmailPart & { headers?: { name: string; value: string }[] };
}

function header(msg: GmailMessage, name: string): string | null {
  return msg.payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? null;
}

async function api<T>(token: string, path: string): Promise<T> {
  const res = await fetch(`${GMAIL}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Gmail API ${res.status}`);
  return (await res.json()) as T;
}

export interface GmailSyncReport extends IngestReport {
  /** False when not connected, or the token could not be refreshed. */
  ok: boolean;
}

/**
 * Imports offers from promotional email: everything since the last import
 * (90 days back on the first run). Returns null when Gmail isn't connected.
 */
export async function syncGmailOffers(db: SQLiteDatabase, index: CatalogIndex): Promise<GmailSyncReport | null> {
  if (!(await loadTokens())) return null;
  const token = await getFreshAccessToken();
  if (!token) return { ok: false, messages: 0, couponsAdded: 0, cardOffersAdded: 0 };

  const since = Number(await getSetting(db, 'gmail_last_sync')) || null;
  const q = encodeURIComponent(gmailQuery(since));
  const list = await api<{ messages?: { id: string }[] }>(token, `/messages?q=${q}&maxResults=${MAX_MESSAGES}`);
  const ids = (list.messages ?? []).map((m) => m.id);

  const captured: CapturedMessage[] = [];
  let newest = since ?? 0;
  // Small batches: kind to the API and to low-end phones.
  for (let i = 0; i < ids.length; i += 10) {
    const batch = await Promise.all(ids.slice(i, i + 10).map((id) => api<GmailMessage>(token, `/messages/${id}?format=full`)));
    for (const msg of batch) {
      const text = extractEmailText(msg.payload);
      if (!text) continue;
      const timestamp = Number(msg.internalDate) || Date.now();
      newest = Math.max(newest, timestamp);
      captured.push({
        id: `email:${msg.id}`,
        source: 'email',
        sender: header(msg, 'From'),
        title: header(msg, 'Subject'),
        text,
        timestamp,
      });
    }
  }

  const report = await ingestMessages(db, index, captured);
  if (newest) await setSetting(db, 'gmail_last_sync', String(newest));
  return { ...report, ok: true };
}
