/**
 * @fileoverview **Πώς λέγεται ένα πεδίο της πρότασης και η τιμή του** (ADR-960 Φ3) — με τις ΙΔΙΕΣ λέξεις με τη φόρμα
 * και την κάρτα· καμία δεύτερη ετικέτα, κανένας δεύτερος μορφοποιητής.
 * @module components/owner-property/intake/intake-value-text
 * @related `components/owner-property/owner-property-facts.ts` (είδος · εμβαδόν · υπνοδωμάτια) ·
 *   `lib/floor/floor-label.ts` (`formatFloorRef`) · `form/OwnerPropertyFields.tsx` (οι ετικέτες των πεδίων)
 *
 * 🔑 **Πλήρη κλειδιά σε τιμή σταθεράς module** (ADR-744): ο τεμαχιστής τα επιλύει ονομαστικά — μια κατάληξη
 * `` `${K}.form.${x}` `` θα έριχνε ολόκληρο το πρόθεμα `offer.form` στο route slice.
 */

import { OFFER_KIND_I18N_KEYS } from '@/components/mandate/offer-kind-labels';
import { isLandProperty } from '@/constants/property-classification';
import { isCanonicalPropertyType } from '@/constants/property-types';
import type { Translate } from '@/i18n/hooks/useTranslation';
import { formatFloorRef } from '@/lib/floor/floor-label';
import { parseFloorRefKey } from '@/lib/floor/floor-ref';
import { formatCurrency } from '@/lib/intl-formatting';
import type { IntakeFieldValue, ListingIntakeField } from '@/lib/owner-property/listing-intake-proposal';
import { isOfferKind } from '@/types/property-offers';

import {
  ownerPropertyAreaFact,
  ownerPropertyBedroomsFact,
  ownerPropertyTypeFact,
} from '../owner-property-facts';

/** Η ετικέτα του πεδίου — η ίδια που δείχνει η φόρμα. */
const INTAKE_FIELD_LABEL_KEY: Readonly<Record<ListingIntakeField, string>> = {
  title: 'property-market:offer.form.titleLabel',
  type: 'property-market:offer.form.typeLabel',
  areaSqm: 'property-market:offer.form.areaLabel',
  floorLevel: 'property-market:offer.form.floorLabel',
  unitNumber: 'property-market:offer.form.unitNumberLabel',
  bedrooms: 'property-market:offer.form.bedroomsLabel',
  offerKinds: 'property-market:offer.offerKind.label',
  askingPrice: 'property-market:offer.form.askingPriceLabel',
  rentPrice: 'property-market:offer.form.rentPriceLabel',
  nightlyRate: 'property-market:offer.form.nightlyRateLabel',
  placeQuery: 'property-market:offer.form.placeQueryLabel',
};

/** Η ετικέτα του πεδίου όπως τη δείχνει η φόρμα για **αυτό** το είδος — η γη έχει «Εμβαδόν οικοπέδου», όπως το πεδίο της φόρμας. */
export function intakeFieldLabel(field: ListingIntakeField, type: string, t: Translate): string {
  if (field === 'areaSqm' && isLandProperty(type)) return t('property-market:offer.form.landAreaLabel');
  return t(INTAKE_FIELD_LABEL_KEY[field]);
}

function numberOf(value: IntakeFieldValue): number | null {
  return typeof value === 'number' ? value : null;
}

function textOf(value: IntakeFieldValue): string {
  return typeof value === 'string' ? value.trim() : '';
}

function offerKindsText(value: IntakeFieldValue, t: Translate): string {
  const kinds = Array.isArray(value) ? value.filter(isOfferKind) : [];
  return kinds.map((kind) => t(OFFER_KIND_I18N_KEYS[kind])).join(' · ');
}

function floorText(value: IntakeFieldValue, t: Translate): string {
  const ref = parseFloorRefKey(textOf(value));
  return ref === null ? '' : formatFloorRef(ref, t);
}

/**
 * **Η τιμή όπως τη διαβάζει ο άνθρωπος** — κενή συμβολοσειρά ⇒ «δεν έχει δοθεί» (το λέει ο καλών με δική του λέξη).
 * `Record` ⇒ νέο πεδίο πρότασης δεν μεταγλωττίζεται χωρίς απάντηση εδώ.
 */
const INTAKE_VALUE_TEXT: Readonly<Record<ListingIntakeField, (value: IntakeFieldValue, t: Translate) => string>> = {
  title: textOf,
  type: (value, t) => {
    const type = textOf(value);
    return isCanonicalPropertyType(type) ? ownerPropertyTypeFact({ type }, t) : '';
  },
  areaSqm: (value, t) => ownerPropertyAreaFact({ areaSqm: numberOf(value) }, t) ?? '',
  floorLevel: floorText,
  unitNumber: textOf,
  bedrooms: (value, t) => ownerPropertyBedroomsFact({ bedrooms: numberOf(value) }, t) ?? '',
  offerKinds: offerKindsText,
  askingPrice: (value) => amountText(value),
  rentPrice: (value) => amountText(value),
  nightlyRate: (value) => amountText(value),
  placeQuery: textOf,
};

function amountText(value: IntakeFieldValue): string {
  const amount = numberOf(value);
  return amount === null ? '' : formatCurrency(amount);
}

export function intakeValueText(field: ListingIntakeField, value: IntakeFieldValue, t: Translate): string {
  return INTAKE_VALUE_TEXT[field](value, t);
}
