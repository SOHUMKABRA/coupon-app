import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Avatar, Badge, Card, Icon, Row } from '@/components/ui';
import { describeConditions, describeExpiry } from '@/core/format';
import type { Coupon, CouponSource, Merchant } from '@/core/types';
import { useTheme } from '@/hooks/use-theme';

const DAY = 24 * 60 * 60 * 1000;

export const SOURCE_LABEL: Record<CouponSource, string> = {
  manual: 'Added by you',
  clipboard: 'Pasted',
  screenshot: 'Screenshot',
  share: 'Shared to app',
  notification: 'Notification',
  sms: 'SMS',
  email: 'Email',
};

export function merchantLabel(coupon: Coupon, merchant: Merchant | undefined): string {
  return merchant?.name ?? coupon.merchantName ?? 'Unknown store';
}

export function CouponCard({
  coupon,
  merchant,
  sourceAppName,
  onPress,
  onCopy,
  now,
}: {
  coupon: Coupon;
  merchant: Merchant | undefined;
  sourceAppName?: string | null;
  onPress: () => void;
  onCopy?: () => void;
  /** Reference time for expiry badges (pass a stable value from the screen). */
  now: number;
}) {
  const theme = useTheme();
  const name = merchantLabel(coupon, merchant);
  const expiry = describeExpiry(coupon.expiresAt, now);
  const expiringSoon = coupon.expiresAt != null && coupon.expiresAt >= now && coupon.expiresAt - now < 3 * DAY;
  const expired = coupon.expiresAt != null && coupon.expiresAt < now;
  const conditions = describeConditions(coupon.discount);
  const via = sourceAppName && sourceAppName !== name ? `via ${sourceAppName}` : SOURCE_LABEL[coupon.source];

  return (
    <Card onPress={onPress} style={coupon.redeemed || expired ? { opacity: 0.6 } : undefined}>
      <Row gap={12} style={{ alignItems: 'flex-start' }}>
        <Avatar name={name} seed={coupon.merchantId ?? name} />
        <View style={{ flex: 1, gap: 2 }}>
          <ThemedText type="caption">{name}</ThemedText>
          <ThemedText type="subtitle" numberOfLines={2}>
            {coupon.title}
          </ThemedText>
          {conditions ? <ThemedText type="caption">{conditions}</ThemedText> : null}
          <Row gap={6} style={{ flexWrap: 'wrap', marginTop: 6 }}>
            {coupon.redeemed ? <Badge label="Used" /> : null}
            {expiry ? <Badge label={expiry} tone={expired ? 'danger' : expiringSoon ? 'warning' : 'neutral'} /> : null}
            {coupon.discount.cashback ? <Badge label="Cashback" tone="success" /> : null}
            <Badge label={via} />
          </Row>
        </View>
      </Row>
      {coupon.code ? (
        <Pressable
          onPress={onCopy}
          accessibilityRole="button"
          accessibilityLabel={`Copy code ${coupon.code}`}
          style={[styles.code, { borderColor: theme.primary, backgroundColor: theme.primarySoft }]}>
          <ThemedText type="code" style={{ color: theme.primary, flex: 1 }}>
            {coupon.code}
          </ThemedText>
          <Icon name="content_copy" size={18} color={theme.primary} />
        </Pressable>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  code: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 4,
  },
});
