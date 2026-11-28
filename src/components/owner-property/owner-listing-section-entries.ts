/**
 * @fileoverview **Τα στοιχεία της λίστας για τις ενότητες της αγγελίας** — ετικέτα, ζωντανή σύνοψη του
 * **αποθηκευμένου** ακινήτου, και σήμα προσοχής όταν η πληρότητα λέει ότι λείπει κάτι κρίσιμο εκεί μέσα.
 * @related ADR-946 §3.4 · `form/owner-listing-edit-sections` (το μητρώο) · `owner-property-sections.ts` (ο συνθέτης) ·
 *   ADR-842 §7.7 (η μηχανή πληρότητας)
 * @module components/owner-property/owner-listing-section-entries
 *
 * 🔑 **Οι ΙΔΙΕΣ λέξεις με την κάρτα** (`offer.card.*` · `properties-enums`) και με τη φόρμα (`offer.offerKind.*`):
 *   η λίστα λέει «2 υπνοδωμάτια» όπως ακριβώς η κάρτα στην επισκόπηση, όχι ένα τρίτο κείμενο.
 * 🔑 **Το ποσό κάθε διάθεσης = το πρώτο αριθμητικό πεδίο της** (`OFFER_NUMBER_FIELDS`, ο ΕΝΑΣ πίνακας της φόρμας).
 */

import type { SectionEntry } from '@/core/layouts';
import { PROPERTY_TYPE_I18N_KEYS } from '@/constants/property-types';
import type { Translate } from '@/i18n/hooks/useTranslation';
import { formatCurrency } from '@/lib/intl-formatting';
import { ownerPropertyFormFrom } from '@/lib/owner-property/owner-property-form-values';
import type { OfferFormTarget } from '@/lib/owner-property/owner-property-routes';
import { ownerPropertyOfferKinds, type OwnerProperty } from '@/types/owner-property';
import type { OfferKind } from '@/types/property-offers';

import {
  OWNER_LISTING_EDIT_SECTION_IDS,
  sectionOfTarget,
  type OwnerListingEditSectionId,
} from './form/owner-listing-edit-sections';
import { OFFER_NUMBER_FIELDS } from './form/OwnerPropertyFields';

const K = 'property-market:offer';
const S = `${K}.sections`;

export interface OwnerListingSectionFacts {
  readonly property: OwnerProperty;
  /** Οι στόχοι φόρμας όπου η πληρότητα βρήκε κάτι **κρίσιμο** να λείπει. */
  readonly criticalTargets: ReadonlySet<OfferFormTarget>;
}

/** Πόσα αρχεία δείχνει η αγγελία: ο φάκελος δηλώνει (`publishedFileIds`), η παλιά αγγελία κρατά το `media[]`. */
function publishedFileCount(property: OwnerProperty): number {
  return property.dossierId === undefined ? property.media.length : (property.publishedFileIds ?? []).length;
}

/** «Διαμέρισμα · 85 τ.μ. · 2 υπνοδωμάτια» — η πρώτη γραμμή της κάρτας, χωρίς όροφο και πόρτα. */
function basicsSummary(property: OwnerProperty, t: Translate): string {
  const parts = [
    property.type === null
      ? t(`${K}.card.typeUnknown`)
      : t(`properties-enums:${PROPERTY_TYPE_I18N_KEYS[property.type]}`),
  ];
  if (property.areaSqm !== null) parts.push(t(`${K}.card.area`, { area: property.areaSqm }));
  if (property.bedrooms !== null) parts.push(t(`${K}.card.bedrooms`, { count: property.bedrooms }));
  return parts.join(' · ');
}

/** Το ποσό μιας διάθεσης όπως το δήλωσε ο κάτοχος· `null` ⇒ δεν δόθηκε (η πληρότητα το λέει χωριστά). */
function offerAmountText(kind: OfferKind, property: OwnerProperty, t: Translate): string | null {
  const field = OFFER_NUMBER_FIELDS[kind][0];
  const value = field === undefined ? null : ownerPropertyFormFrom(property)[field.name];
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return kind === 'exchange' ? t(`${S}.offers.percentage`, { value }) : formatCurrency(value);
}

/** «Πώληση 130.000 € · Ενοικίαση 600 €». */
function offersSummary(property: OwnerProperty, t: Translate): string {
  const kinds = ownerPropertyOfferKinds(property);
  if (kinds.length === 0) return t(`${S}.offers.none`);
  return kinds
    .map((kind) => {
      const amount = offerAmountText(kind, property, t);
      const label = t(`${K}.offerKind.${kind}`);
      return amount === null ? label : t(`${S}.offers.item`, { kind: label, amount });
    })
    .join(' · ');
}

const SUMMARY_OF: Readonly<Record<OwnerListingEditSectionId, (property: OwnerProperty, t: Translate) => string>> = {
  photos: (property, t) => t(`${S}.photos.count`, { count: publishedFileCount(property) }),
  basics: basicsSummary,
  offers: offersSummary,
  place: (property, t) => (property.place.kind === 'declared' ? property.place.label : t(`${K}.card.noPlace`)),
};

const TITLE_KEY: Readonly<Record<OwnerListingEditSectionId, string>> = {
  photos: `${S}.photos.title`,
  basics: `${S}.basics.title`,
  offers: `${S}.offers.title`,
  place: `${S}.place.title`,
};

/** Η ετικέτα μιας ενότητας αγγελίας — η ίδια στη λίστα και στο κουμπί «λείπει κάτι εκεί». */
export function ownerListingSectionLabel(sectionId: OwnerListingEditSectionId, t: Translate): string {
  return t(TITLE_KEY[sectionId]);
}

/** Τα στοιχεία της ομάδας «Η αγγελία», με τη σειρά του μητρώου. */
export function ownerListingSectionEntries(facts: OwnerListingSectionFacts, t: Translate): readonly SectionEntry[] {
  const attentionSections = new Set([...facts.criticalTargets].map(sectionOfTarget));
  const group = t(`${S}.groups.listing`);
  const attentionLabel = t(`${S}.missingCritical`);
  return OWNER_LISTING_EDIT_SECTION_IDS.map((id) => ({
    id,
    label: ownerListingSectionLabel(id, t),
    summary: SUMMARY_OF[id](facts.property, t),
    attentionLabel: attentionSections.has(id) ? attentionLabel : undefined,
    group,
  }));
}
