import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, Switch, ToastAndroid, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, Field, Icon, Row } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { describeDiscount } from '@/core/format';
import { parseOffer, type ParsedCardOffer } from '@/core/parser/offer-parser';
import { normalizeQuery } from '@/core/text';
import type { CouponSource, Discount } from '@/core/types';
import { useTheme } from '@/hooks/use-theme';
import { recognizeTextInImage } from '@/services/capture';
import { useAppData } from '@/state/app-data';

type Kind = Discount['kind'];

function numberOrNull(s: string): number | null {
  const n = Number(s.replace(/[^\d.]/g, ''));
  return s.trim() && Number.isFinite(n) ? n : null;
}

/** "31/12/2026" or "31-12-26" → end of that day; null if empty or invalid. */
function parseDateInput(s: string): number | null | 'invalid' {
  if (!s.trim()) return null;
  const m = s.trim().match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2}|\d{4})$/);
  if (!m) return 'invalid';
  const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  const d = new Date(y, Number(m[2]) - 1, Number(m[1]), 23, 59, 59, 999);
  return d.getDate() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 ? d.getTime() : 'invalid';
}

function formatDateInput(ts: number | null): string {
  if (ts == null) return '';
  const d = new Date(ts);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

export default function AddCouponScreen() {
  const theme = useTheme();
  const { index, addCoupon, addCardOffer } = useAppData();

  const [raw, setRaw] = useState('');
  const [source, setSource] = useState<CouponSource>('manual');
  const [reading, setReading] = useState(false);
  const [merchantText, setMerchantText] = useState('');
  const [merchantId, setMerchantId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [kind, setKind] = useState<Kind>('flat');
  const [value, setValue] = useState('');
  const [maxDiscount, setMaxDiscount] = useState('');
  const [minOrder, setMinOrder] = useState('');
  const [cashback, setCashback] = useState(false);
  const [expiry, setExpiry] = useState('');
  const [link, setLink] = useState('');
  const [title, setTitle] = useState('');
  const [cardOffer, setCardOffer] = useState<ParsedCardOffer | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const merchantSuggestions = useMemo(() => {
    const q = normalizeQuery(merchantText);
    if (!q || (merchantId && index.merchantById.get(merchantId)?.name === merchantText)) return [];
    return index.catalog.merchants.filter((m) => [m.name, ...m.aliases].some((a) => normalizeQuery(a).includes(q))).slice(0, 6);
  }, [merchantText, merchantId, index]);

  const readOffer = (text: string, from: CouponSource) => {
    setRaw(text);
    setSource(from);
    const parsed = parseOffer({ text }, index);
    if (!parsed) {
      setNotice("Couldn't find an offer in this text. Fill in the details below.");
      return;
    }
    setNotice(null);
    const c = parsed.coupon;
    if (c) {
      if (c.merchantId) {
        setMerchantId(c.merchantId);
        setMerchantText(c.merchantName ?? '');
      }
      setCode(c.code ?? '');
      setKind(c.discount.kind === 'unknown' ? 'flat' : c.discount.kind);
      setValue(c.discount.value?.toString() ?? '');
      setMaxDiscount(c.discount.maxDiscount?.toString() ?? '');
      setMinOrder(c.discount.minOrder?.toString() ?? '');
      setCashback(c.discount.cashback);
      setExpiry(formatDateInput(c.expiresAt));
      setLink(c.link ?? '');
      setTitle('');
    }
    setCardOffer(parsed.cardOffer);
  };

  const readImage = async (uri: string, from: CouponSource) => {
    setReading(true);
    try {
      const text = await recognizeTextInImage(uri);
      if (!text.trim()) setNotice('No text found in that image.');
      else readOffer(text, from);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Could not read the screenshot.');
    } finally {
      setReading(false);
    }
  };

  // Prefill when something was sent via Android's Share menu: syncs the form once
  // with what ShareActivity stored, so the setState calls here are intended.
  const shared = useLocalSearchParams<{ sharedText?: string; sharedImage?: string }>();
  useEffect(() => {
    const text = typeof shared.sharedText === 'string' ? shared.sharedText.trim() : '';
    const image = typeof shared.sharedImage === 'string' ? shared.sharedImage : '';
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (text) readOffer(text, 'share');
    else if (image) void readImage(image, 'share');
    // Run once for the share this screen was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shared.sharedText, shared.sharedImage]);

  const pasteFromClipboard = async () => {
    const text = await Clipboard.getStringAsync();
    if (!text.trim()) {
      ToastAndroid.show('Clipboard is empty', ToastAndroid.SHORT);
      return;
    }
    readOffer(text, 'clipboard');
  };

  const pickScreenshot = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (res.canceled || !res.assets[0]) return;
    await readImage(res.assets[0].uri, 'screenshot');
  };

  const save = async () => {
    const expiresAt = parseDateInput(expiry);
    if (expiresAt === 'invalid') {
      ToastAndroid.show('Expiry should look like 31/12/2026', ToastAndroid.LONG);
      return;
    }
    const discount: Discount = {
      kind: numberOrNull(value) == null ? 'unknown' : kind === 'unknown' ? 'flat' : kind,
      value: numberOrNull(value),
      maxDiscount: kind === 'percent' ? numberOrNull(maxDiscount) : null,
      minOrder: numberOrNull(minOrder),
      cashback,
    };
    const trimmedCode = code.trim().toUpperCase() || null;
    const merchantName = merchantText.trim() || null;
    if (!trimmedCode && discount.kind === 'unknown' && !title.trim() && !cardOffer) {
      ToastAndroid.show('Add at least a code, a discount or a title', ToastAndroid.LONG);
      return;
    }

    let added = false;
    if (trimmedCode || discount.kind !== 'unknown' || title.trim()) {
      added = await addCoupon({
        title: title.trim() || describeDiscount(discount) || (trimmedCode ? `Code ${trimmedCode}` : 'Offer'),
        code: trimmedCode,
        merchantId,
        merchantName: merchantId ? (index.merchantById.get(merchantId)?.name ?? merchantName) : merchantName,
        discount,
        expiresAt,
        source,
        sourceApp: null,
        rawText: raw.trim() || null,
        link: link.trim() || null,
      });
    }
    if (cardOffer) {
      added = (await addCardOffer({ ...cardOffer, source: 'manual' })) || added;
    }
    ToastAndroid.show(added ? 'Saved' : 'You already have this offer', ToastAndroid.SHORT);
    router.back();
  };

  return (
    <ScrollView contentContainerStyle={{ padding: Spacing.three, gap: Spacing.three, paddingBottom: Spacing.six }} keyboardShouldPersistTaps="handled">
      <Card>
        <ThemedText type="smallBold">Quick fill</ThemedText>
        <ThemedText type="caption">Paste an offer message or pick a screenshot. We&apos;ll read the code, discount and expiry for you.</ThemedText>
        <Row>
          <Button label="Paste" icon="content_paste" variant="secondary" onPress={() => void pasteFromClipboard()} style={{ flex: 1 }} />
          <Button label="Screenshot" icon="image" variant="secondary" loading={reading} onPress={() => void pickScreenshot()} style={{ flex: 1 }} />
        </Row>
        <Field placeholder="…or type / paste the offer text here" value={raw} onChangeText={setRaw} multiline />
        {raw.trim() ? <Button label="Read offer" icon="auto_awesome" variant="ghost" compact onPress={() => readOffer(raw, source === 'manual' ? 'clipboard' : source)} /> : null}
        {notice ? (
          <ThemedText type="caption" style={{ color: theme.warning }}>
            {notice}
          </ThemedText>
        ) : null}
      </Card>

      {cardOffer ? (
        <Card style={{ backgroundColor: theme.successSoft, borderColor: theme.successSoft }}>
          <Row>
            <Icon name="credit_card" color={theme.success} />
            <ThemedText type="smallBold" style={{ flex: 1, color: theme.success }}>
              Bank offer found
            </ThemedText>
          </Row>
          <ThemedText type="small">{cardOffer.title}. It will be saved to your card offers.</ThemedText>
        </Card>
      ) : null}

      <View style={{ gap: Spacing.two }}>
        <Field
          label="Store"
          placeholder="e.g. Myntra"
          value={merchantText}
          onChangeText={(t) => {
            setMerchantText(t);
            setMerchantId(null);
          }}
        />
        {merchantSuggestions.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
            {merchantSuggestions.map((m) => (
              <Chip
                key={m.id}
                label={m.name}
                onPress={() => {
                  setMerchantId(m.id);
                  setMerchantText(m.name);
                }}
              />
            ))}
          </View>
        ) : null}
      </View>

      <Field label="Coupon code" placeholder="e.g. SAVE200 (leave empty if none)" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} />

      <View style={{ gap: Spacing.two }}>
        <ThemedText type="caption">Discount</ThemedText>
        <Row>
          <Chip label="Flat ₹ off" selected={kind === 'flat'} onPress={() => setKind('flat')} />
          <Chip label="% off" selected={kind === 'percent'} onPress={() => setKind('percent')} />
        </Row>
        <Row style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <Field placeholder={kind === 'percent' ? 'Percent, e.g. 10' : 'Amount in ₹, e.g. 200'} value={value} onChangeText={setValue} keyboardType="numeric" />
          </View>
          {kind === 'percent' ? (
            <View style={{ flex: 1 }}>
              <Field placeholder="Up to ₹ (optional)" value={maxDiscount} onChangeText={setMaxDiscount} keyboardType="numeric" />
            </View>
          ) : null}
        </Row>
        <Field placeholder="Minimum order ₹ (optional)" value={minOrder} onChangeText={setMinOrder} keyboardType="numeric" />
        <Row>
          <ThemedText type="small" style={{ flex: 1 }}>
            Paid as cashback
          </ThemedText>
          <Switch value={cashback} onValueChange={setCashback} trackColor={{ true: theme.primary, false: theme.border }} thumbColor={theme.backgroundElement} />
        </Row>
      </View>

      <Field label="Valid till" placeholder="DD/MM/YYYY (optional)" value={expiry} onChangeText={setExpiry} keyboardType="numbers-and-punctuation" />
      <Field label="Link" placeholder="https://… (optional)" value={link} onChangeText={setLink} autoCapitalize="none" keyboardType="url" />
      <Field label="Title" placeholder="Optional, e.g. Birthday voucher" value={title} onChangeText={setTitle} />

      <Button label="Save offer" icon="check_circle" onPress={() => void save()} />
    </ScrollView>
  );
}
