import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, ToastAndroid, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, Field, Icon, Row } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { normalizeQuery } from '@/core/text';
import type { CardNetwork, CardType } from '@/core/types';
import { useTheme } from '@/hooks/use-theme';
import { useAppData } from '@/state/app-data';
import { networkLabel } from '@/state/labels';

const NETWORKS: CardNetwork[] = ['visa', 'mastercard', 'rupay', 'amex', 'diners'];

export default function AddCardScreen() {
  const theme = useTheme();
  const { index, addCard } = useAppData();
  const [bankQuery, setBankQuery] = useState('');
  const [bankId, setBankId] = useState<string | null>(null);
  const [cardId, setCardId] = useState<string | null>(null);
  const [cardType, setCardType] = useState<CardType>('credit');
  const [network, setNetwork] = useState<CardNetwork | null>(null);
  const [last4, setLast4] = useState('');
  const [nickname, setNickname] = useState('');

  const bank = bankId ? index.bankById.get(bankId) : undefined;
  const banks = useMemo(() => {
    const q = normalizeQuery(bankQuery);
    return index.catalog.banks.filter((b) => !q || [b.name, ...b.aliases].some((a) => normalizeQuery(a).includes(q)));
  }, [bankQuery, index]);

  const variants = bank?.cards.filter((c) => c.type === cardType) ?? [];
  const last4Valid = last4 === '' || /^\d{4}$/.test(last4);

  const save = async () => {
    if (!bankId || !network || !last4Valid) return;
    await addCard({ bankId, cardId, cardType, network, label: nickname.trim() || null, last4: last4 || null });
    ToastAndroid.show('Card added', ToastAndroid.SHORT);
    router.back();
  };

  return (
    <ScrollView contentContainerStyle={{ padding: Spacing.three, gap: Spacing.three, paddingBottom: Spacing.six }} keyboardShouldPersistTaps="handled">
      <Card style={{ backgroundColor: theme.successSoft, borderColor: theme.successSoft }}>
        <Row style={{ alignItems: 'flex-start' }}>
          <Icon name="lock" size={18} color={theme.success} />
          <ThemedText type="small" style={{ flex: 1 }}>
            We only need the bank and card type to match offers. Never enter your full card number, CVV or expiry here.
          </ThemedText>
        </Row>
      </Card>

      <View style={{ gap: Spacing.two }}>
        <ThemedText type="subtitle">1. Bank</ThemedText>
        {bank ? (
          <Row>
            <Chip label={bank.name} selected />
            <Button
              label="Change"
              variant="ghost"
              compact
              onPress={() => {
                setBankId(null);
                setCardId(null);
              }}
            />
          </Row>
        ) : (
          <>
            <Field placeholder="Search bank, e.g. HDFC" value={bankQuery} onChangeText={setBankQuery} autoCorrect={false} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
              {banks.map((b) => (
                <Chip key={b.id} label={b.name} onPress={() => setBankId(b.id)} />
              ))}
            </View>
          </>
        )}
      </View>

      {bank ? (
        <>
          <View style={{ gap: Spacing.two }}>
            <ThemedText type="subtitle">2. Card type</ThemedText>
            <Row>
              <Chip
                label="Credit card"
                selected={cardType === 'credit'}
                onPress={() => {
                  setCardType('credit');
                  setCardId(null);
                }}
              />
              <Chip
                label="Debit card"
                selected={cardType === 'debit'}
                onPress={() => {
                  setCardType('debit');
                  setCardId(null);
                }}
              />
            </Row>
            {variants.length ? (
              <>
                <ThemedText type="caption">Which card? (helps match card-specific offers)</ThemedText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
                  {variants.map((v) => (
                    <Chip key={v.id} label={v.name} selected={cardId === v.id} onPress={() => setCardId(cardId === v.id ? null : v.id)} />
                  ))}
                  <Chip label="Other / not listed" selected={cardId == null} onPress={() => setCardId(null)} />
                </View>
              </>
            ) : null}
          </View>

          <View style={{ gap: Spacing.two }}>
            <ThemedText type="subtitle">3. Network</ThemedText>
            <ThemedText type="caption">Printed on the card (some offers are only for RuPay, Visa…)</ThemedText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
              {NETWORKS.map((n) => (
                <Chip key={n} label={networkLabel(n)} selected={network === n} onPress={() => setNetwork(n)} />
              ))}
            </View>
          </View>

          <Field
            label="Last 4 digits (optional)"
            placeholder="1234"
            value={last4}
            onChangeText={(t) => setLast4(t.replace(/\D/g, '').slice(0, 4))}
            keyboardType="number-pad"
            maxLength={4}
            hint={last4Valid ? 'Only used to tell your cards apart.' : 'Enter exactly 4 digits or leave empty.'}
          />
          <Field label="Nickname (optional)" placeholder="e.g. Shopping card" value={nickname} onChangeText={setNickname} />

          <Button label="Add card" icon="check_circle" onPress={() => void save()} disabled={!network || !last4Valid} />
        </>
      ) : null}
    </ScrollView>
  );
}
