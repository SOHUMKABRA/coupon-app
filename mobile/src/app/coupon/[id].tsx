import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { merchantLabel, SOURCE_LABEL } from '@/components/coupon-card';
import { ThemedText } from '@/components/themed-text';
import { Avatar, Badge, Button, Card, EmptyState, Icon, Row } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { describeConditions, describeDiscount, describeExpiry, formatRupees } from '@/core/format';
import { buildRedirectUrl } from '@/core/search/search';
import { useTheme } from '@/hooks/use-theme';
import { copyCode, redeem } from '@/services/open-merchant';
import { useAppData } from '@/state/app-data';
import { sourceName } from '@/state/labels';

export default function CouponDetailScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { coupons, index, installedPackages, setRedeemed, removeCoupon } = useAppData();
  const [showRaw, setShowRaw] = useState(false);
  const coupon = coupons.find((c) => c.id === id);

  if (!coupon) {
    return <EmptyState icon="error" title="Offer not found" body="It may have been deleted." />;
  }

  const merchant = coupon.merchantId ? index.merchantById.get(coupon.merchantId) : undefined;
  const name = merchantLabel(coupon, merchant);
  const url = coupon.link ?? (merchant ? buildRedirectUrl(merchant, '') : null);
  const from = sourceName(coupon.sourceApp, index);
  const d = coupon.discount;

  const details: [string, string][] = [];
  const disc = describeDiscount(d);
  if (disc) details.push(['Discount', disc]);
  if (d.minOrder != null) details.push(['Minimum order', formatRupees(d.minOrder)]);
  details.push(['Valid till', describeExpiry(coupon.expiresAt) ?? 'Not mentioned']);
  details.push(['Found in', from ? `${SOURCE_LABEL[coupon.source]} from ${from}` : SOURCE_LABEL[coupon.source]]);
  details.push(['Saved on', new Date(coupon.createdAt).toLocaleDateString('en-IN')]);

  const confirmDelete = () =>
    Alert.alert('Delete this offer?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await removeCoupon(coupon.id);
          router.back();
        },
      },
    ]);

  return (
    <ScrollView contentContainerStyle={{ padding: Spacing.three, gap: Spacing.three, paddingBottom: Spacing.six }}>
      <Row gap={12}>
        <Avatar name={name} seed={coupon.merchantId ?? name} size={52} />
        <View style={{ flex: 1 }}>
          <ThemedText type="caption">{name}</ThemedText>
          <ThemedText type="heading">{coupon.title}</ThemedText>
          {describeConditions(d) ? <ThemedText type="caption">{describeConditions(d)}</ThemedText> : null}
        </View>
      </Row>

      {coupon.code ? (
        <Pressable
          onPress={() => void copyCode(coupon.code!)}
          style={[styles.code, { borderColor: theme.primary, backgroundColor: theme.primarySoft }]}
          accessibilityRole="button"
          accessibilityLabel={`Copy code ${coupon.code}`}>
          <ThemedText type="code" style={{ color: theme.primary, fontSize: 22 }}>
            {coupon.code}
          </ThemedText>
          <Row gap={4}>
            <Icon name="content_copy" size={16} color={theme.primary} />
            <ThemedText type="caption" style={{ color: theme.primary }}>
              Tap to copy
            </ThemedText>
          </Row>
        </Pressable>
      ) : (
        <Badge label="No code needed — applied at checkout or via the app" />
      )}

      {url ? (
        <Button
          label={coupon.code ? `Copy code & open ${name}` : `Open ${name}`}
          icon="open_in_new"
          onPress={() => void redeem(coupon.code, url, merchant ?? null, installedPackages)}
        />
      ) : null}

      <Card>
        {details.map(([k, v]) => (
          <Row key={k}>
            <ThemedText type="small" themeColor="textSecondary" style={{ width: 120 }}>
              {k}
            </ThemedText>
            <ThemedText type="small" style={{ flex: 1 }}>
              {v}
            </ThemedText>
          </Row>
        ))}
      </Card>

      {coupon.rawText ? (
        <Card onPress={() => setShowRaw((v) => !v)}>
          <Row>
            <ThemedText type="smallBold" style={{ flex: 1 }}>
              Original message
            </ThemedText>
            <Icon name={showRaw ? 'expand_less' : 'expand_more'} size={20} />
          </Row>
          {showRaw ? (
            <ThemedText type="small" selectable>
              {coupon.rawText}
            </ThemedText>
          ) : null}
        </Card>
      ) : null}

      <Row>
        <Button
          label={coupon.redeemed ? 'Mark as unused' : 'Mark as used'}
          icon="check_circle"
          variant="secondary"
          onPress={() => void setRedeemed(coupon.id, !coupon.redeemed)}
          style={{ flex: 1 }}
        />
        <Button label="Delete" icon="delete" variant="danger" onPress={confirmDelete} style={{ flex: 1 }} />
      </Row>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  code: { borderWidth: 1.5, borderStyle: 'dashed', borderRadius: 14, paddingVertical: Spacing.three, alignItems: 'center', gap: 4 },
});
