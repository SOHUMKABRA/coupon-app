import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { CouponCard, merchantLabel } from '@/components/coupon-card';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, EmptyState, Field, Icon, IconButton, Row, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import type { Coupon } from '@/core/types';
import { useTheme } from '@/hooks/use-theme';
import { copyCode } from '@/services/open-merchant';
import { smsEnabled, useAppData } from '@/state/app-data';
import { sourceName } from '@/state/labels';

type Filter = 'active' | 'expiring' | 'used' | 'expired';

const DAY = 24 * 60 * 60 * 1000;

function byExpiry(a: Coupon, b: Coupon) {
  // Soonest expiry first; offers without an expiry go last, newest first.
  if (a.expiresAt != null && b.expiresAt != null) return a.expiresAt - b.expiresAt;
  if (a.expiresAt != null) return -1;
  if (b.expiresAt != null) return 1;
  return b.createdAt - a.createdAt;
}

export default function OffersScreen() {
  const theme = useTheme();
  const { coupons, index, syncing, sync, notificationAccess, smsGranted } = useAppData();
  const [filter, setFilter] = useState<Filter>('active');
  const [merchantId, setMerchantId] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [now] = useState(() => Date.now());

  const isExpired = (c: Coupon) => c.expiresAt != null && c.expiresAt < now;
  const activeCoupons = useMemo(() => coupons.filter((c) => !c.redeemed && !(c.expiresAt != null && c.expiresAt < now)), [coupons, now]);

  // Merchants that currently have active offers, most offers first.
  const merchantChips = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of activeCoupons) if (c.merchantId) counts.set(c.merchantId, (counts.get(c.merchantId) ?? 0) + 1);
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([id, n]) => ({ id, n, name: index.merchantById.get(id)?.name ?? id }));
  }, [activeCoupons, index]);

  const visible = useMemo(() => {
    const q = text.trim().toLowerCase();
    return coupons
      .filter((c) => {
        if (filter === 'active') return !c.redeemed && !isExpired(c);
        if (filter === 'expiring') return !c.redeemed && c.expiresAt != null && c.expiresAt >= now && c.expiresAt - now < 7 * DAY;
        if (filter === 'used') return c.redeemed;
        return isExpired(c) && !c.redeemed;
      })
      .filter((c) => !merchantId || c.merchantId === merchantId)
      .filter((c) => {
        if (!q) return true;
        const m = merchantLabel(c, c.merchantId ? index.merchantById.get(c.merchantId) : undefined);
        return `${m} ${c.title} ${c.code ?? ''} ${c.rawText ?? ''}`.toLowerCase().includes(q);
      })
      .sort(byExpiry);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coupons, filter, merchantId, text, index, now]);

  const captureOff = !notificationAccess && !(smsEnabled && smsGranted);

  return (
    <Screen
      title="My offers"
      subtitle={`${activeCoupons.length} active offer${activeCoupons.length === 1 ? '' : 's'} across ${merchantChips.length} store${merchantChips.length === 1 ? '' : 's'}`}
      action={<IconButton icon="add" label="Add an offer" onPress={() => router.push('/add-coupon')} color={theme.primary} />}
      refreshing={syncing}
      onRefresh={() => void sync()}>
      {captureOff ? (
        <Card style={{ backgroundColor: theme.primarySoft, borderColor: theme.primarySoft }}>
          <Row>
            <Icon name="auto_awesome" color={theme.primary} />
            <ThemedText type="smallBold" style={{ flex: 1, color: theme.primary }}>
              Collect offers automatically
            </ThemedText>
          </Row>
          <ThemedText type="small">
            Let CouponVault read offer notifications{smsEnabled ? ' and promotional SMS' : ''} from your apps. Everything stays on this phone.
          </ThemedText>
          <Button label="Set up" icon="bolt" compact onPress={() => router.push('/settings')} style={{ alignSelf: 'flex-start' }} />
        </Card>
      ) : null}

      <Field placeholder="Search your offers" value={text} onChangeText={setText} returnKeyType="search" />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.two }}>
        <Chip label="Active" selected={filter === 'active'} onPress={() => setFilter('active')} />
        <Chip label="Expiring soon" icon="schedule" selected={filter === 'expiring'} onPress={() => setFilter('expiring')} />
        <Chip label="Used" selected={filter === 'used'} onPress={() => setFilter('used')} />
        <Chip label="Expired" selected={filter === 'expired'} onPress={() => setFilter('expired')} />
      </ScrollView>

      {merchantChips.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.two }}>
          <Chip label="All stores" selected={merchantId == null} onPress={() => setMerchantId(null)} icon="storefront" />
          {merchantChips.map((m) => (
            <Chip key={m.id} label={`${m.name} · ${m.n}`} selected={merchantId === m.id} onPress={() => setMerchantId(merchantId === m.id ? null : m.id)} />
          ))}
        </ScrollView>
      ) : null}

      {visible.length === 0 ? (
        <EmptyState
          icon="redeem"
          title={coupons.length === 0 ? 'No offers yet' : 'Nothing here'}
          body={
            coupons.length === 0
              ? 'Turn on automatic capture, or add an offer by pasting a message or picking a screenshot.'
              : 'Try another filter or search.'
          }
          action={coupons.length === 0 ? <Button label="Add an offer" icon="add" onPress={() => router.push('/add-coupon')} /> : undefined}
        />
      ) : (
        <View style={{ gap: Spacing.two }}>
          {visible.map((c) => (
            <CouponCard
              key={c.id}
              coupon={c}
              now={now}
              merchant={c.merchantId ? index.merchantById.get(c.merchantId) : undefined}
              sourceAppName={sourceName(c.sourceApp, index)}
              onPress={() => router.push({ pathname: '/coupon/[id]', params: { id: c.id } })}
              onCopy={c.code ? () => void copyCode(c.code!) : undefined}
            />
          ))}
        </View>
      )}
    </Screen>
  );
}
