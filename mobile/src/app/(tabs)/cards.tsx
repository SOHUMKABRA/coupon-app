import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Badge, Button, Card, EmptyState, Icon, IconButton, Row, Screen, SectionTitle } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { describeConditions, describeExpiry } from '@/core/format';
import { isActive, qualifyingCards } from '@/core/search/search';
import { useTheme } from '@/hooks/use-theme';
import { useAppData } from '@/state/app-data';
import { bankName, cardLabel, networkLabel, offerScope } from '@/state/labels';

export default function CardsScreen() {
  const theme = useTheme();
  const { cards, allCardOffers, index, removeCard, removeCardOffer } = useAppData();
  const [now] = useState(() => Date.now());

  const offers = useMemo(
    () =>
      allCardOffers
        .filter((o) => isActive(o.validUntil, now))
        .map((offer) => ({ offer, cards: qualifyingCards(offer, cards) }))
        .filter((x) => x.cards.length > 0),
    [allCardOffers, cards, now],
  );

  const confirmRemoveCard = (id: string, label: string) =>
    Alert.alert('Remove card?', label, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => void removeCard(id) },
    ]);

  const confirmRemoveOffer = (id: string) =>
    Alert.alert('Delete this offer?', 'It was captured from a message on this phone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void removeCardOffer(id) },
    ]);

  return (
    <Screen
      title="My cards"
      subtitle="Only the bank and card type are stored, never card numbers"
      action={<IconButton icon="add" label="Add a card" onPress={() => router.push('/add-card')} color={theme.primary} />}>
      {cards.length === 0 ? (
        <EmptyState
          icon="credit_card"
          title="Add the cards you hold"
          body="We'll match bank and card offers to them when you search for something to buy."
          action={<Button label="Add a card" icon="add" onPress={() => router.push('/add-card')} />}
        />
      ) : (
        <View style={{ gap: Spacing.two }}>
          {cards.map((card) => {
            const label = cardLabel(card, index);
            return (
              <Card key={card.id}>
                <Row gap={12}>
                  <View style={{ width: 44, height: 30, borderRadius: 6, backgroundColor: theme.primary, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name="credit_card" size={18} color={theme.onPrimary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <ThemedText type="subtitle">{label}</ThemedText>
                    <Row gap={6} style={{ marginTop: 4 }}>
                      <Badge label={card.cardType === 'credit' ? 'Credit' : 'Debit'} />
                      <Badge label={networkLabel(card.network)} />
                    </Row>
                  </View>
                  <IconButton icon="delete" label={`Remove ${label}`} onPress={() => confirmRemoveCard(card.id, label)} color={theme.textSecondary} />
                </Row>
              </Card>
            );
          })}
        </View>
      )}

      {cards.length > 0 ? (
        <>
          <SectionTitle>{`Offers on your cards (${offers.length})`}</SectionTitle>
          {offers.length === 0 ? (
            <ThemedText type="small" themeColor="textSecondary">
              No card offers yet. Bank offer SMS and notifications are picked up automatically once capture is on.
            </ThemedText>
          ) : (
            offers.map(({ offer, cards: matched }) => {
              const expiry = describeExpiry(offer.validUntil, now);
              const conditions = describeConditions(offer.discount);
              const captured = offer.source !== 'catalog';
              return (
                <Card key={offer.id} onPress={captured ? () => confirmRemoveOffer(offer.id) : undefined}>
                  <ThemedText type="caption">{bankName(offer.bankId, index)}</ThemedText>
                  <ThemedText type="subtitle">{offer.title}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {offerScope(offer, index)}
                    {conditions ? ` · ${conditions}` : ''}
                  </ThemedText>
                  <ThemedText type="caption">Works with: {matched.map((c) => cardLabel(c, index)).join(', ')}</ThemedText>
                  <Row gap={6} style={{ flexWrap: 'wrap' }}>
                    {offer.sample ? <Badge label="Demo offer" tone="warning" /> : null}
                    {offer.source === 'sms' ? <Badge label="From SMS" /> : null}
                    {offer.source === 'notification' ? <Badge label="From notification" /> : null}
                    {offer.source === 'email' ? <Badge label="From email" /> : null}
                    {offer.discount.cashback ? <Badge label="Cashback" tone="success" /> : null}
                    {expiry ? <Badge label={expiry} /> : null}
                  </Row>
                </Card>
              );
            })
          )}
        </>
      ) : null}
    </Screen>
  );
}
