import { router } from 'expo-router';
import { useDeferredValue, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { MerchantResultCard } from '@/components/merchant-result';
import { CouponCard } from '@/components/coupon-card';
import { ThemedText } from '@/components/themed-text';
import { Badge, Button, Card, Chip, EmptyState, Field, Row, Screen, SectionTitle } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { search } from '@/core/search/search';
import { useTheme } from '@/hooks/use-theme';
import { copyCode, openMerchant } from '@/services/open-merchant';
import { useAppData } from '@/state/app-data';
import { sourceName } from '@/state/labels';

const SUGGESTIONS = ['Sunglasses', 'Shoes', 'Mobile phone', 'Pizza', 'Groceries', 'Flights', 'Movie tickets', 'Medicines'];

export default function FindDealsScreen() {
  const theme = useTheme();
  const { index, coupons, cards, allCardOffers, installedPackages } = useAppData();
  const [query, setQuery] = useState('');
  const [priceText, setPriceText] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [now] = useState(() => Date.now());

  const price = useMemo(() => {
    const n = Number(priceText.replace(/[^\d.]/g, ''));
    return Number.isFinite(n) && n > 0 ? n : null;
  }, [priceText]);

  const result = useMemo(() => {
    if (!deferredQuery.trim()) return null;
    return search(deferredQuery, { index, coupons, cardOffers: allCardOffers, cards, installedPackages }, price);
  }, [deferredQuery, index, coupons, allCardOffers, cards, installedPackages, price]);

  const withOffers = result?.merchants.filter((m) => m.coupons.length + m.cardOffers.length > 0) ?? [];
  const withoutOffers = result?.merchants.filter((m) => m.coupons.length + m.cardOffers.length === 0) ?? [];
  const nothingRecognised = result && result.categories.length === 0 && result.namedMerchants.length === 0;

  return (
    <Screen title="Find deals" subtitle="See every offer you can use before you buy">
      <Field
        placeholder="What are you buying? e.g. sunglasses"
        value={query}
        onChangeText={setQuery}
        returnKeyType="search"
        autoCorrect={false}
      />
      <Field
        placeholder="Price in ₹ (optional, for exact savings)"
        value={priceText}
        onChangeText={setPriceText}
        keyboardType="numeric"
      />

      {cards.length === 0 ? (
        <Card style={{ backgroundColor: theme.warningSoft, borderColor: theme.warningSoft }}>
          <ThemedText type="small">Add the cards you hold to also see bank and card offers here.</ThemedText>
          <Button label="Add a card" icon="credit_card" variant="secondary" compact onPress={() => router.push('/add-card')} style={{ alignSelf: 'flex-start' }} />
        </Card>
      ) : null}

      {!result ? (
        <>
          <SectionTitle>Try</SectionTitle>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
            {SUGGESTIONS.map((s) => (
              <Chip key={s} label={s} onPress={() => setQuery(s)} />
            ))}
          </View>
        </>
      ) : nothingRecognised && result.textMatches.length === 0 ? (
        <EmptyState
          icon="search"
          title="We couldn't match that"
          body={`Try a simpler product word (like "shoes" or "laptop") or a store name (like "Myntra").`}
        />
      ) : (
        <>
          {result.categories.length ? (
            <Row gap={6} style={{ flexWrap: 'wrap' }}>
              <ThemedText type="caption">Looking in</ThemedText>
              {result.categories.map((c) => (
                <Badge key={c.id} label={c.name} tone="primary" />
              ))}
            </Row>
          ) : null}

          {withOffers.length ? (
            <>
              <SectionTitle>{`Where you can save (${withOffers.length})`}</SectionTitle>
              {withOffers.map((m) => (
                <MerchantResultCard key={m.merchant.id} result={m} index={index} installedPackages={installedPackages} hasPrice={price != null} />
              ))}
            </>
          ) : (
            <Card>
              <ThemedText type="small">
                None of your saved coupons or card offers apply here yet. You can still compare prices at these stores.
              </ThemedText>
            </Card>
          )}

          {result.textMatches.length ? (
            <>
              <SectionTitle>Other offers that mention it</SectionTitle>
              {result.textMatches.map((c) => (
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
            </>
          ) : null}

          {withoutOffers.length ? (
            <>
              <SectionTitle>Also sells this</SectionTitle>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.two }}>
                {withoutOffers.map((m) => (
                  <Chip
                    key={m.merchant.id}
                    label={m.merchant.name}
                    icon={m.installed ? 'apps' : 'open_in_new'}
                    onPress={() => void openMerchant(m.redirectUrl, m.merchant, installedPackages)}
                  />
                ))}
              </ScrollView>
            </>
          ) : null}
        </>
      )}
    </Screen>
  );
}
