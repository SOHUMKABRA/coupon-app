import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Switch, ToastAndroid, View } from 'react-native';

import { DeveloperCredit } from '@/components/developer-credit';
import { ErrorBoundary } from '@/components/error-boundary';
import { GmailSection } from '@/components/gmail-section';
import { ThemedText } from '@/components/themed-text';
import { Badge, Button, Card, Chip, Icon, Row, Screen, SectionTitle } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { nativeCaptureAvailable, openNotificationAccessSettings, requestSmsPermission } from '@/services/capture';
import { catalogUrl } from '@/services/catalog-update';
import { GMAIL_CLIENT_ID } from '@/services/gmail';
import { smsEnabled, useAppData } from '@/state/app-data';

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
          // A Gmail problem must never take the app down: contain it to this card.
          <ErrorBoundary
            name="Gmail section"
            fallback={
              <ThemedText type="small" themeColor="textSecondary">
                Gmail is unavailable right now. Everything else keeps working.
              </ThemedText>
            }>
            <GmailSection />
          </ErrorBoundary>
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
