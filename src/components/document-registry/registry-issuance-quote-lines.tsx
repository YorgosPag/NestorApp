'use client';

/**
 * @fileoverview ADR-915 §42 — **οι γραμμές της προσφοράς** στο ιστορικό της κάρτας: η προσφορά (σύνολο · είδος ·
 *   ισχύς), η αναθεώρηση μετά την αυτοψία με την αρχική της, και το παραστατικό (ΜΑΡΚ).
 * @related RegistryIssuanceHistory.tsx (το ιστορικό) · OwnerIssuanceBidList.tsx · lib/document-validity/issuance-quote.ts (τα σύνολα)
 * @module components/document-registry/registry-issuance-quote-lines
 *
 * 🔑 ADR-945 §8.4 Φ3α — **δύο γεγονότα, δύο στιγμές**: η προσφορά (`quote.at`) και το παραστατικό (`receipt.at`, μετά την
 *    έγκριση). Το χρονολογικό ιστορικό τα ζητά χωριστά· το `quoteLines` μένει η σύνθεσή τους για τη λίστα προσφορών.
 */

import React from 'react';

import type { useTranslation } from '@/i18n/hooks/useTranslation';
import type { IssuanceAssignmentRecord } from '@/lib/document-validity/issuance-assignment';
import { quoteTotalsOf } from '@/lib/document-validity/issuance-quote';
import { formatDate, formatDateTime } from '@/lib/intl-formatting';
import { formatMinor } from '@/lib/money/money';
import { QUOTE_KEYS } from '@/components/document-registry/issuance-labels';
import { basisText } from '@/components/document-registry/issuance-quote-labels';
import { DELIVERY_KEYS } from '@/components/document-registry/issuance-delivery-labels';

type Translate = ReturnType<typeof useTranslation>['t'];

/** Η προσφορά — πότε ήρθε, σύνολο · είδος · ισχύς, παράδοση, και η αρχική της αν αναθεωρήθηκε. */
export function quoteOfferLines(t: Translate, record: Pick<IssuanceAssignmentRecord, 'quote'>): React.ReactNode[] {
  const { quote } = record;
  if (quote === null) return [];
  const total = formatMinor(quoteTotalsOf(quote).totalMinor);
  return [
    <li key="quote">{t(QUOTE_KEYS.line, { at: formatDateTime(quote.at), total, basis: basisText(t, quote.basis), date: formatDate(quote.validUntil) })}</li>,
    quote.deliveryBusinessDays === null ? null : <li key="quote-delivery">{t(DELIVERY_KEYS.quoteDays, { count: quote.deliveryBusinessDays })}</li>,
    quote.previous === null ? null : (
      <li key="quote-revised">{t(QUOTE_KEYS.revisedLine, { total, previous: formatMinor(quoteTotalsOf(quote.previous).totalMinor) })}</li>
    ),
  ];
}

/** Το παραστατικό της εγκεκριμένης τιμής (ΜΑΡΚ) — η `issuedOn` είναι **ημέρα**, όχι στιγμή. */
export function receiptLines(t: Translate, record: Pick<IssuanceAssignmentRecord, 'receipt'>): React.ReactNode[] {
  const { receipt } = record;
  return receipt === null ? [] : [<li key="receipt">{t(QUOTE_KEYS.receiptLine, { mark: receipt.mark, date: formatDate(receipt.issuedOn) })}</li>];
}

export function quoteLines(t: Translate, record: IssuanceAssignmentRecord): React.ReactNode[] {
  if (record.quote === null) return [];
  return [...quoteOfferLines(t, record), ...receiptLines(t, record)];
}
