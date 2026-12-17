import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Avatar, Badge, Button, Card, Icon, Row } from '@/components/ui';
import type { CatalogIndex } from '@/core/catalog';
import { describeConditions, describeDiscount, formatRupees } from '@/core/format';
import type { CardOfferMatch, CouponMatch, MerchantResult } from '@/core/search/search';
import { useTheme } from '@/hooks/use-theme';
import { copyCode, redeem } from '@/services/open-merchant';
import { cardLabel } from '@/state/labels';

function CouponLine({ m }: { m: CouponMatch }) {
  const theme = useTheme();
  const c = m.coupon;
  return (
    <Row style={{ alignItems: 'flex-start' }}>
      <Icon name="sell" size={18} color={theme.primary} />
      <View style={{ flex: 1 }}>
        <ThemedText type="small">{c.title}</ThemedText>
        {describeConditions(c.discount) ? <ThemedText type="caption">{describeConditions(c.discount)}</ThemedText> : null}
      </View>
      {m.saving != null ? <ThemedText type="smallBold">{formatRupees(m.saving)}</ThemedText> : null}
      {c.code ? (
        <Pressable onPress={() => void copyCode(c.code!)} style={[styles.code, { borderColor: theme.primary }]} accessibilityLabel={`Copy ${c.code}`}>
          <ThemedText type="caption" style={{ color: theme.primary, fontWeight: '700' }}>
            {c.code}
          </ThemedText>
        </Pressable>
      ) : null}
    </Row>
  );
}

function CardOfferLine({ m, index }: { m: CardOfferMatch; index: CatalogIndex }) {
  const theme = useTheme();
  const o = m.offer;
  return (
    <Row style={{ alignItems: 'flex-start' }}>
      <Icon name="credit_card" size={18} color={theme.success} />
      <View style={{ flex: 1 }}>
        <ThemedText type="small">{describeDiscount(o.discount) ?? o.title}</ThemedText>
        <ThemedText type="caption">
          {m.cards.map((c) => cardLabel(c, index)).join(', ')}
          {describeConditions(o.discount) ? ` · ${describeConditions(o.discount)}` : ''}
        </ThemedText>
      </View>
      {o.sample ? <Badge label="Demo" tone="warning" /> : null}
      {m.saving != null ? <ThemedText type="smallBold">{formatRupees(m.saving)}</ThemedText> : null}
    </Row>
  );
}

export function MerchantResultCard({
  result,
  index,
  installedPackages,
  hasPrice,
}: {
  result: MerchantResult;
  index: CatalogIndex;
  installedPackages: Set<string>;
  hasPrice: boolean;
}) {
  const theme = useTheme();
  const [expanded, setExpanded] = useState(false);
  const { merchant, best, coupons, cardOffers } = result;
  const extra = coupons.length + cardOffers.length - (best.coupon ? 1 : 0) - (best.cardOffer ? 1 : 0);
  const headline =
    hasPrice && best.saving != null && best.saving > 0
      ? `Save about ${formatRupees(best.saving)}`
      : [best.coupon && describeDiscount(best.coupon.coupon.discount), best.cardOffer && describeDiscount(best.cardOffer.offer.discount)]
          .filter(Boolean)
          .join(' + ');

  return (
    <Card>
      <Row gap={12}>
        <Avatar name={merchant.name} seed={merchant.id} />
        <View style={{ flex: 1 }}>
          <ThemedText type="subtitle">{merchant.name}</ThemedText>
          {headline ? (
            <ThemedText type="smallBold" style={{ color: theme.success }}>
              {headline}
            </ThemedText>
          ) : null}
        </View>
        {result.installed ? <Badge label="App installed" tone="primary" /> : null}
      </Row>

      <View style={{ gap: 10 }}>
        {(expanded ? coupons : best.coupon ? [best.coupon] : []).map((m) => (
          <CouponLine key={m.coupon.id} m={m} />
        ))}
        {(expanded ? cardOffers : best.cardOffer ? [best.cardOffer] : []).map((m) => (
          <CardOfferLine key={m.offer.id} m={m} index={index} />
        ))}
      </View>

      {extra > 0 ? (
        <Pressable onPress={() => setExpanded((v) => !v)} style={{ paddingVertical: 4 }}>
          <ThemedText type="caption" style={{ color: theme.primary }}>
            {expanded ? 'Show less' : `+${extra} more offer${extra === 1 ? '' : 's'}`}
          </ThemedText>
        </Pressable>
      ) : null}

      <Button
        label={best.coupon?.coupon.code ? `Copy code & shop on ${merchant.name}` : `Shop on ${merchant.name}`}
        icon="open_in_new"
        onPress={() => void redeem(best.coupon?.coupon.code ?? null, best.coupon?.coupon.link ?? result.redirectUrl, merchant, installedPackages)}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  code: { borderWidth: 1, borderStyle: 'dashed', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
});
