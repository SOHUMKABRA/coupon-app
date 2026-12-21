import * as Application from 'expo-application';
import * as Google from 'expo-auth-session/providers/google';
import Constants from 'expo-constants';
import { useSQLiteContext } from 'expo-sqlite';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { ToastAndroid } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Badge, Button, Icon, Row } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { connectGmail, disconnectGmail, getGmailAccount, GMAIL_CLIENT_ID, GMAIL_SCOPES, syncGmailOffers } from '@/services/gmail';
import { useAppData } from '@/state/app-data';

// Finishes a pending Google sign-in when the browser returns to the app.
WebBrowser.maybeCompleteAuthSession();

/**
 * Where Google sends the user back after sign-in. Set explicitly so the library never
 * has to work it out from the build environment (that path can throw). The app registers
 * this package-name scheme in app.config.ts, and the Google Android client must allow it
 * ("Enable custom URI scheme" in Google Cloud).
 */
const APP_ID = Application.applicationId ?? Constants.expoConfig?.android?.package ?? 'com.couponvault.app';
export const GMAIL_REDIRECT_URI = `${APP_ID}:/oauthredirect`;

/**
 * Rendered ONLY when GMAIL_CLIENT_ID is set: Google's useAuthRequest throws during
 * render when the client id is missing, which would crash the whole screen.
 */
export function GmailSection() {
  const theme = useTheme();
  const app = useAppData();
  const db = useSQLiteContext();
  const [gmail, setGmail] = useState<string | null>(null);
  const [gmailBusy, setGmailBusy] = useState(false);
  const [request, response, promptAsync] = Google.useAuthRequest({
    androidClientId: GMAIL_CLIENT_ID,
    scopes: GMAIL_SCOPES,
    redirectUri: GMAIL_REDIRECT_URI,
  });

  useEffect(() => {
    void getGmailAccount().then(setGmail);
  }, []);

  const importGmail = async (showToast = true) => {
    setGmailBusy(true);
    try {
      const r = await syncGmailOffers(db, app.index);
      await app.reload();
      if (!showToast) return;
      if (!r?.ok) ToastAndroid.show('Could not reach Gmail. Try reconnecting.', ToastAndroid.LONG);
      else {
        const added = r.couponsAdded + r.cardOffersAdded;
        ToastAndroid.show(added ? `Found ${added} offer${added === 1 ? '' : 's'} in your email` : 'No new offers in your email', ToastAndroid.SHORT);
      }
    } catch {
      if (showToast) ToastAndroid.show('Could not reach Gmail. Check your connection.', ToastAndroid.LONG);
    } finally {
      setGmailBusy(false);
    }
  };

  useEffect(() => {
    if (response?.type !== 'success' || !response.authentication) return;
    const auth = response.authentication;
    void (async () => {
      const email = await connectGmail(auth);
      setGmail(email ?? 'Connected');
      ToastAndroid.show('Gmail connected. Importing offers…', ToastAndroid.SHORT);
      await importGmail();
    })();
    // importGmail is stable enough for this one-shot response effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [response]);

  const disconnect = async () => {
    await disconnectGmail();
    setGmail(null);
    ToastAndroid.show('Gmail disconnected', ToastAndroid.SHORT);
  };

  if (gmail) {
    return (
      <>
        <Row>
          <Icon name="check_circle" color={theme.success} />
          <ThemedText type="smallBold" style={{ flex: 1 }} numberOfLines={1}>
            {gmail}
          </ThemedText>
          <Badge label="Connected" tone="success" />
        </Row>
        <ThemedText type="small" themeColor="textSecondary">
          Offers are imported from promotional emails (Gmail&apos;s Promotions tab). Mail is read on this phone only and
          never uploaded anywhere.
        </ThemedText>
        <Row>
          <Button label="Import now" icon="sync" variant="secondary" loading={gmailBusy} onPress={() => void importGmail()} />
          <Button label="Disconnect" variant="ghost" onPress={() => void disconnect()} />
        </Row>
      </>
    );
  }
  return (
    <>
      <ThemedText type="small" themeColor="textSecondary">
        Many coupons arrive by email. Connect your Google account to import offers from promotional mail — emails are
        read on this phone only, and you can disconnect any time.
      </ThemedText>
      <Button label="Connect Gmail" icon="mail" variant="secondary" disabled={!request} onPress={() => void promptAsync()} />
    </>
  );
}
