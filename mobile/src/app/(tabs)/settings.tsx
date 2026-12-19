import * as Google from 'expo-auth-session/providers/google';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Switch, ToastAndroid, View } from 'react-native';

import { DeveloperCredit } from '@/components/developer-credit';
import { ThemedText } from '@/components/themed-text';
import { Badge, Button, Card, Chip, Icon, Row, Screen, SectionTitle } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { nativeCaptureAvailable, openNotificationAccessSettings, requestSmsPermission } from '@/services/capture';
import { catalogUrl } from '@/services/catalog-update';
import { connectGmail, disconnectGmail, getGmailAccount, GMAIL_CLIENT_ID, GMAIL_SCOPES, syncGmailOffers } from '@/services/gmail';
import { smsEnabled, useAppData } from '@/state/app-data';

// Finishes a pending Google sign-in when the browser returns to the app.
WebBrowser.maybeCompleteAuthSession();

function formatTime(ts: number | null): string {
  if (!ts) return 'never';
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function StatusRow({ icon, title, on, children }: { icon: 'notifications_active' | 'sms'; title: string; on: boolean; children: React.ReactNode }) {
  const theme = useTheme();
  return (
    <View style={{ gap: Spacing.two }}>
      <Row>
        <Icon name={icon} color={on ? theme.success : theme.textSecondary} />
        <ThemedText type="smallBold" style={{ flex: 1 }}>
          {title}
        </ThemedText>
        <Badge label={on ? 'On' : 'Off'} tone={on ? 'success' : 'neutral'} />
      </Row>
      {children}
    </View>
  );
}

/**
 * Rendered ONLY when GMAIL_CLIENT_ID is set: Google's useAuthRequest throws during
 * render when the client id is missing, which would crash the whole screen.
 */
function GmailSection() {
  const theme = useTheme();
  const app = useAppData();
  const db = useSQLiteContext();
  const [gmail, setGmail] = useState<string | null>(null);
  const [gmailBusy, setGmailBusy] = useState(false);
  const [request, response, promptAsync] = Google.useAuthRequest({
    androidClientId: GMAIL_CLIENT_ID,
    scopes: GMAIL_SCOPES,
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

export default function SettingsScreen() {
  const theme = useTheme();
  const app = useAppData();
  const [busy, setBusy] = useState(false);

  const installedMerchants = useMemo(
    () => app.index.catalog.merchants.filter((m) => m.packages.some((p) => app.installedPackages.has(p))),
    [app.index, app.installedPackages],
  );

  const syncNow = async () => {
    setBusy(true);
    const r = await app.sync();
    setBusy(false);
    if (r) {
      const added = r.couponsAdded + r.cardOffersAdded;
      ToastAndroid.show(added ? `Found ${added} new offer${added === 1 ? '' : 's'}` : 'No new offers', ToastAndroid.SHORT);
    }
  };

  const allowSms = async () => {
    const granted = await requestSmsPermission();
    app.refreshDeviceState();
    if (granted) await syncNow();
  };

  const toggleReminders = async (v: boolean) => {
    const canNotify = await app.setExpiryReminders(v);
    if (v && !canNotify) {
      ToastAndroid.show('Allow notifications for CouponVault in Android settings to get reminders', ToastAndroid.LONG);
    }
  };

  const checkCatalog = async () => {
    const r = await app.refreshCatalog();
    const msg = { updated: 'Catalog updated', unchanged: 'Already up to date', 'not-configured': 'No update source set', failed: 'Could not update catalog' }[r];
    ToastAndroid.show(msg, ToastAndroid.SHORT);
  };

  const confirmWipe = () =>
    Alert.alert('Delete all data?', 'All offers, cards and settings on this phone will be erased. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete everything', style: 'destructive', onPress: () => void app.wipe() },
    ]);

  return (
    <Screen title="Settings">
      {!nativeCaptureAvailable ? (
        <Card style={{ backgroundColor: theme.warningSoft, borderColor: theme.warningSoft }}>
          <ThemedText type="small">
            Automatic capture needs the installed app build (APK). It isn&apos;t available in Expo Go.
          </ThemedText>
        </Card>
      ) : null}

      <SectionTitle>Automatic capture</SectionTitle>
      <Card>
        <StatusRow icon="notifications_active" title="Offer notifications" on={app.notificationAccess}>
          <ThemedText type="small" themeColor="textSecondary">
            Reads offers from notifications of your shopping, food, payment and bank apps. Chats (WhatsApp, Telegram…), messages from people and OTPs are always ignored.
          </ThemedText>
          {!app.notificationAccess ? (
            <Button label="Turn on notification access" icon="notifications_active" variant="secondary" onPress={() => void openNotificationAccessSettings()} disabled={!nativeCaptureAvailable} />
          ) : null}
        </StatusRow>

        <View style={{ height: 1, backgroundColor: theme.border, marginVertical: Spacing.two }} />

        {smsEnabled ? (
          <StatusRow icon="sms" title="Promotional SMS" on={app.smsGranted}>
            <ThemedText type="small" themeColor="textSecondary">
              Imports offers from business SMS (bank and shopping senders) from the last 90 days, then keeps up with new ones. SMS from people are skipped.
            </ThemedText>
            {!app.smsGranted ? <Button label="Allow SMS access" icon="sms" variant="secondary" onPress={() => void allowSms()} disabled={!nativeCaptureAvailable} /> : null}
          </StatusRow>
        ) : (
          <ThemedText type="small" themeColor="textSecondary">
            SMS offers are picked up from your SMS app&apos;s notifications in this version.
          </ThemedText>
        )}

        <Row style={{ marginTop: Spacing.two }}>
          <ThemedText type="caption" style={{ flex: 1 }}>
            Last checked: {formatTime(app.lastSync)}
          </ThemedText>
          <Button label="Check now" icon="sync" compact variant="ghost" loading={busy || app.syncing} onPress={() => void syncNow()} />
        </Row>
      </Card>

      <SectionTitle>{`Your apps (${installedMerchants.length})`}</SectionTitle>
      <Card>
        <ThemedText type="small" themeColor="textSecondary">
          Supported apps found on this phone. Their offers are shown first and links open straight in the app.
        </ThemedText>
        {installedMerchants.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
            {installedMerchants.map((m) => (
              <Chip key={m.id} label={m.name} />
            ))}
          </View>
        ) : (
          <ThemedText type="small">None detected yet.</ThemedText>
        )}
        <Button
          label="Get offers from these apps"
          icon="notifications_active"
          variant="secondary"
          onPress={() => router.push('/setup-apps')}
          disabled={!nativeCaptureAvailable}
        />
      </Card>

      <SectionTitle>Gmail</SectionTitle>
      <Card>
        {GMAIL_CLIENT_ID ? (
          <GmailSection />
        ) : (
          <ThemedText type="small" themeColor="textSecondary">
            Gmail import is off in this build. It needs a free Google sign-in key — the README explains the setup.
          </ThemedText>
        )}
      </Card>

      <SectionTitle>Reminders</SectionTitle>
      <Card>
        <Row>
          <View style={{ flex: 1 }}>
            <ThemedText type="smallBold">Expiry reminders</ThemedText>
            <ThemedText type="caption">A notification the evening before and the morning an offer expires.</ThemedText>
          </View>
          <Switch
            value={app.expiryReminders}
            onValueChange={(v) => void toggleReminders(v)}
            trackColor={{ true: theme.primary, false: theme.border }}
            thumbColor={theme.backgroundElement}
          />
        </Row>
      </Card>

      <SectionTitle>Card offers</SectionTitle>
      <Card>
        <Row>
          <View style={{ flex: 1 }}>
            <ThemedText type="smallBold">Show demo card offers</ThemedText>
            <ThemedText type="caption">Sample bank offers for trying the app. They are not real offers.</ThemedText>
          </View>
          <Switch
            value={app.showDemoOffers}
            onValueChange={(v) => void app.setShowDemoOffers(v)}
            trackColor={{ true: theme.primary, false: theme.border }}
            thumbColor={theme.backgroundElement}
          />
        </Row>
        <Row>
          <ThemedText type="caption" style={{ flex: 1 }}>
            Catalog version: {app.index.catalog.version}
          </ThemedText>
          {catalogUrl ? <Button label="Check for updates" compact variant="ghost" onPress={() => void checkCatalog()} /> : null}
        </Row>
      </Card>

      <SectionTitle>Privacy</SectionTitle>
      <Card>
        {[
          'Your offers and cards are stored only on this phone. There is no account and no server.',
          'Card numbers, CVV and expiry are never asked for or stored.',
          'OTPs, chats and messages from people are never read or saved.',
          'Screenshots are read on the device; they are not uploaded.',
          'If you connect Gmail, your mail is fetched straight from Google to this phone and never passes through anyone else.',
        ].map((line) => (
          <Row key={line} style={{ alignItems: 'flex-start' }}>
            <Icon name="lock" size={16} color={theme.success} />
            <ThemedText type="small" style={{ flex: 1 }}>
              {line}
            </ThemedText>
          </Row>
        ))}
      </Card>

      <Button label="Delete all data" icon="delete_forever" variant="danger" onPress={confirmWipe} />

      <DeveloperCredit />
    </Screen>
  );
}
