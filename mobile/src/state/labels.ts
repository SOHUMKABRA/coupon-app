import type { CatalogIndex } from '@/core/catalog';
import { ANY_BANK, detectBankFromSender, detectMerchantFromSender } from '@/core/parser/offer-parser';
import type { CardOffer, UserCard } from '@/core/types';

/** Human name for where an offer came from: "PhonePe", "HDFC Bank", or the raw SMS header. */
export function sourceName(sourceApp: string | null, index: CatalogIndex): string | null {
  if (!sourceApp) return null;
  return (
    detectMerchantFromSender(sourceApp, index)?.name ??
    detectBankFromSender(sourceApp, index)?.name ??
    (sourceApp.includes('.') ? null : sourceApp)
  );
}

export function bankName(bankId: string, index: CatalogIndex): string {
  if (bankId === ANY_BANK) return 'Any bank';
  return index.bankById.get(bankId)?.name ?? bankId;
}

const NETWORK_LABEL: Record<string, string> = { visa: 'Visa', mastercard: 'Mastercard', rupay: 'RuPay', amex: 'Amex', diners: 'Diners' };

export function networkLabel(n: string): string {
  return NETWORK_LABEL[n] ?? n;
}

/** "HDFC Bank Millennia ••1234" */
export function cardLabel(card: UserCard, index: CatalogIndex): string {
  const bank = index.bankById.get(card.bankId);
  const variant = card.cardId ? bank?.cards.find((c) => c.id === card.cardId)?.name : null;
  const name = card.label || [bank?.name ?? card.bankId, variant ?? (card.cardType === 'credit' ? 'Credit card' : 'Debit card')].join(' ');
  return card.last4 ? `${name} ••${card.last4}` : name;
}

/** "On Myntra, AJIO" / "On eyewear" / "On all online spends" */
export function offerScope(offer: CardOffer, index: CatalogIndex): string {
  if (offer.merchantIds.length) {
    return `On ${offer.merchantIds.map((id) => index.merchantById.get(id)?.name ?? id).join(', ')}`;
  }
  if (offer.categoryIds.length) {
    return `On ${offer.categoryIds.map((id) => index.categoryById.get(id)?.name.toLowerCase() ?? id).join(', ')}`;
  }
  return 'On online spends';
}
