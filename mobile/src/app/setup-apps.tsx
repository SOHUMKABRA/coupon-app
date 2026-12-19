import { useMemo, useState } from 'react';
import { ToastAndroid, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Avatar, Badge, Button, Card, Icon, Row, Screen, SectionTitle } from '@/components/ui';
import type { Merchant } from '@/core/types';
import { useTheme } from '@/hooks/use-theme';
import { nativeCaptureAvailable, openAppNotificationSettings, openNotificationAccessSettings } from '@/services/capture';
import { useAppData } from '@/state/app-data';

const DAY = 24 * 60 * 60 * 1000;

function lastOfferLabel(ts: number | null, now: number): { text: string; ok: boolean } {
  if (!ts) return { text: 'No offers received yet', ok: false };
  const days = Math.floor((now - ts) / DAY);
  if (days <= 0) return { text: 'Last offer: today', ok: true };
  if (days === 1) return { text: 'Last offer: yesterday', ok: true };
  return { text: `Last offer: ${days} days ago`, ok: days <= 14 };
}

interface AppRow {
  merchant: Merchant;
  package: string;
  lastOffer: number | null;
}

export default function SetupAppsScreen() {
  const theme = useTheme();
  const app = useAppData();
  // Time of opening the screen; a useState initialiser keeps render pure.
  const [now] = useState(() => Date.now());

  const rows = useMemo<AppRow[]>(() => {
    // Newest offer that arrived as a notification, per merchant.
    const latest = new Map<string, number>();
    for (const c of app.coupons) {
      if (c.source !== 'notification') continue;
      const id = c.merchantId ?? c.sourceApp;
      if (!id) continue;
      latest.set(id, Math.max(latest.get(id) ?? 0, c.createdAt));
    }
    return app.index.catalog.merchants
      .map((m) => ({ merchant: m, package: m.packages.find((p) => app.installedPackages.has(p)) }))
      .filter((r): r is { merchant: Merchant; package: string } => r.package != null)
      .map((r) => ({ ...r, lastOffer: latest.get(r.merchant.id) ?? latest.get(r.package) ?? null }))
      .sort((a, b) => a.merchant.name.localeCompare(b.merchant.name));
  }, [app.index, app.installedPackages, app.coupons]);

  const openFor = async (row: AppRow) => {
    const opened = await openAppNotificationSettings(row.package);
    if (!opened) ToastAndroid.show(`Could not open settings for ${row.merchant.name}`, ToastAndroid.SHORT);
  };

  return (
    <Screen title="Get offers from your apps">
      <ThemedText type="small" themeColor="textSecondary">
        Most apps send their coupons as notifications. Two steps make sure none are missed. Nothing here gives CouponVault
        access inside those apps — it only lets their offer notifications through.
      </ThemedText>

      <SectionTitle>Step 1 · Let CouponVault see notifications</SectionTitle>
      <Card>
        <Row>
          <Icon name="notifications_active" color={app.notificationAccess ? theme.success : theme.textSecondary} />
          <ThemedText type="smallBold" style={{ flex: 1 }}>
            Notification access
          </ThemedText>
          <Badge label={app.notificationAccess ? 'On' : 'Off'} tone={app.notificationAccess ? 'success' : 'neutral'} />
        </Row>
        {!app.notificationAccess ? (
          <Button
            label="Turn on notification access"
            icon="notifications_active"
            variant="secondary"
            onPress={() => void openNotificationAccessSettings()}
            disabled={!nativeCaptureAvailable}
          />
        ) : (
          <ThemedText type="small" themeColor="textSecondary">
            Done. Offer notifications are being collected.
          </ThemedText>
        )}
      </Card>

      <SectionTitle>{`Step 2 · Turn on offers in your apps (${rows.length})`}</SectionTitle>
      <Card>
        <ThemedText type="small" themeColor="textSecondary">
          Tap an app, then make sure its notifications are on — including the “Promotions” or “Offers” category if it has
          one. Apps often switch these off by default.
        </ThemedText>
        {rows.length ? (
          rows.map((row) => {
            const status = lastOfferLabel(row.lastOffer, now);
            return (
              <Row key={row.merchant.id} style={{ alignItems: 'center' }}>
                <Avatar name={row.merchant.name} seed={row.merchant.id} size={36} />
                <View style={{ flex: 1 }}>
                  <ThemedText type="smallBold">{row.merchant.name}</ThemedText>
                  <ThemedText type="caption" style={status.ok ? { color: theme.success } : undefined}>
                    {status.text}
                  </ThemedText>
                </View>
                <Button label="Open" icon="open_in_new" compact variant="ghost" onPress={() => void openFor(row)} />
              </Row>
            );
          })
        ) : (
          <ThemedText type="small">No supported shopping, food, payment or travel apps were found on this phone.</ThemedText>
        )}
      </Card>

      <Card style={{ backgroundColor: theme.warningSoft, borderColor: theme.warningSoft }}>
        <Row style={{ alignItems: 'flex-start' }}>
          <Icon name="error" size={16} />
          <ThemedText type="small" style={{ flex: 1 }}>
            On some phones (Xiaomi, Oppo, Vivo…) the button opens the app&apos;s info page instead — tap “Notifications”
            there. “No offers received yet” can also simply mean the app hasn&apos;t sent any since setup.
          </ThemedText>
        </Row>
      </Card>
    </Screen>
  );
}
