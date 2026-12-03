/**
 * @fileoverview **Τα στοιχεία της λίστας για τις ενότητες της αγγελίας** — ετικέτα, ζωντανή σύνοψη του
 * **αποθηκευμένου** ακινήτου, και σήμα προσοχής όταν η πληρότητα λέει ότι λείπει κάτι κρίσιμο εκεί μέσα.
 * @related ADR-946 §3.4 · `form/owner-listing-edit-sections` (το μητρώο) · `owner-property-sections.ts` (ο συνθέτης) ·
 *   ADR-842 §7.7 (η μηχανή πληρότητας)
 * @module components/owner-property/owner-listing-section-entries
 *
 * 🔑 **Οι ΙΔΙΕΣ λέξεις με την κάρτα** (`offer.card.*` · `properties-enums`) και με τη φόρμα (`offer.offerKind.*`):
 *   η λίστα λέει «2 υπνοδωμάτια» όπως ακριβώς η κάρτα στην επισκόπηση, όχι ένα τρίτο κείμενο.
 * 🔑 **Το ποσό κάθε διάθεσης = `offerAmount`** (`lib/offers/offer-amount`, ο ΕΝΑΣ κριτής «ποιο ποσό κουβαλά η διάθεση»).
 * 🔑 **Δύο αναγνώστες, ένας πυρήνας** (ADR-959 §4.2): η σελίδα της αγγελίας (αποθηκευμένο ακίνητο) και ο έλεγχος πριν
 *   από την καταχώρηση (προσχέδιο της φόρμας) — και οι δύο μέσω {@link ownerListingSectionSummary}.
 */

import type { SectionEntry } from '@/core/layouts';
import type { Translate } from '@/i18n/hooks/useTranslation';
import { formatCurrency } from '@/lib/intl-formatting';
import { offerAmount } from '@/lib/offers/offer-amount';
import type { OfferFormTarget } from '@/lib/owner-property/owner-property-routes';
import { ownerPropertyOfferKinds, type OwnerProperty, type OwnerPropertyDraft } from '@/types/owner-property';
import { isOpenOffer, type PropertyOffer } from '@/types/property-offers';
import { readEnergyCertificate } from '@/lib/energy-certificate/energy-certificate';
import {
  ENERGY_CERTIFICATE_ABSENCE_KEY,
  ENERGY_CLASS_LABEL_KEY,
} from '@/lib/energy-certificate/energy-certificate-keys';

import {
  OWNER_LISTING_EDIT_SECTION_IDS,
  ownerListingSectionApplies,
  sectionOfTarget,
  type OwnerListingEditSectionId,
} from './form/owner-listing-edit-sections';
import {
  joinOwnerPropertyFacts,
  ownerPropertyAreaFact,
  ownerPropertyBedroomsFact,
  ownerPropertyPlaceFact,
  ownerPropertyTypeFact,
} from './owner-property-facts';

const K = 'property-market:offer';
const S = `${K}.sections`;

export interface OwnerListingSectionFacts {
  readonly property: OwnerProperty;
  /** Οι στόχοι φόρμας όπου η πληρότητα βρήκε κάτι **κρίσιμο** να λείπει. */
  readonly criticalTargets: ReadonlySet<OfferFormTarget>;
}

/**
 * **Ό,τι διαβάζει μια σύνοψη ενότητας** — η αποθηκευμένη αγγελία **ή** το προσχέδιο της φόρμας (ADR-959 §4.2).
 *
 * 🔑 **Ο κοινός πυρήνας είναι το `OwnerPropertyDraft`**, όχι οι τιμές της φόρμας: το προσχέδιο έχει ήδη περάσει από
 * τον ΕΝΑ μετασχηματισμό (`ownerPropertyDraftFrom` — κανονικοποίηση είδους, «οικόπεδο ⇒ χωρίς υπνοδωμάτια», τόπος),
 * άρα ο έλεγχος πριν από την καταχώρηση δεν ξανακρίνει τίποτα. Κάθε `OwnerProperty` **είναι** `OwnerPropertyDraft`.
 */
export interface OwnerListingSummarySource {
  readonly listing: OwnerPropertyDraft;
  /** Η αγγελία έχει φάκελο (ADR-866): τα αρχεία της είναι τα `publishedFileIds`, αλλιώς το παλιό `media[]`. */
  readonly hasDossier: boolean;
}

/** Η αποθηκευμένη αγγελία ως πηγή σύνοψης. */
export function ownerListingSummarySourceOf(property: OwnerProperty): OwnerListingSummarySource {
  return { listing: property, hasDossier: property.dossierId !== undefined };
}

/** Πόσα αρχεία δείχνει η αγγελία: ο φάκελος δηλώνει (`publishedFileIds`), η παλιά αγγελία κρατά το `media[]`. */
function publishedFileCount({ listing, hasDossier }: OwnerListingSummarySource): number {
  return hasDossier ? (listing.publishedFileIds ?? []).length : listing.media.length;
}

/** «Διαμέρισμα · 85 τ.μ. · 2 υπνοδωμάτια» — η πρώτη γραμμή της κάρτας, χωρίς όροφο και πόρτα (λέξεις: `owner-property-facts`). */
function basicsSummary({ listing }: OwnerListingSummarySource, t: Translate): string {
  return joinOwnerPropertyFacts([
    ownerPropertyTypeFact(listing, t),
    ownerPropertyAreaFact(listing, t),
    ownerPropertyBedroomsFact(listing, t),
  ]);
}

/** Το ποσό μιας διάθεσης όπως το δήλωσε ο κάτοχος· `null` ⇒ δεν δόθηκε (η πληρότητα το λέει χωριστά). */
function offerAmountText(offer: PropertyOffer, t: Translate): string | null {
  const value = offerAmount(offer);
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return offer.kind === 'exchange' ? t(`${S}.offers.percentage`, { value }) : formatCurrency(value);
}

/** «Πώληση 130.000 € · Ενοικίαση 600 €». */
function offersSummary({ listing }: OwnerListingSummarySource, t: Translate): string {
  const kinds = ownerPropertyOfferKinds(listing);
  if (kinds.length === 0) return t(`${S}.offers.none`);
  return kinds
    .map((kind) => {
      const offer = listing.offers.find((candidate) => candidate.kind === kind);
      const amount = offer === undefined ? null : offerAmountText(offer, t);
      const label = t(`${K}.offerKind.${kind}`);
      return amount === null ? label : t(`${S}.offers.item`, { kind: label, amount });
    })
    .join(' · ');
}

/** «Ενεργειακή κλάση B» · «Εξαιρείται» · «Δεν δηλώθηκε» — οι ΙΔΙΕΣ λέξεις κλάσης/απουσίας με την αγγελία του κοινού. */
function energySummary({ listing }: OwnerListingSummarySource, t: Translate): string {
  const certificate = readEnergyCertificate(listing.energy);
  if (certificate.class !== null) {
    return t(`${S}.energy.class`, { energyClass: t(ENERGY_CLASS_LABEL_KEY[certificate.class]) });
  }
  if (certificate.absence !== null) return t(ENERGY_CERTIFICATE_ABSENCE_KEY[certificate.absence]);
  return t(`${S}.energy.undeclared`);
}

const SUMMARY_OF: Readonly<
  Record<OwnerListingEditSectionId, (source: OwnerListingSummarySource, t: Translate) => string>
> = {
  photos: (source, t) => t(`${S}.photos.count`, { count: publishedFileCount(source) }),
  basics: basicsSummary,
  offers: offersSummary,
  energy: energySummary,
  place: ({ listing }, t) => ownerPropertyPlaceFact(listing) ?? t(`${K}.card.noPlace`),
};

/** Η σύνοψη **μίας** ενότητας — ίδια στη σελίδα της αγγελίας και στον έλεγχο πριν από την καταχώρηση (ADR-959). */
export function ownerListingSectionSummary(
  sectionId: OwnerListingEditSectionId,
  source: OwnerListingSummarySource,
  t: Translate,
): string {
  return SUMMARY_OF[sectionId](source, t);
}

const TITLE_KEY: Readonly<Record<OwnerListingEditSectionId, string>> = {
  photos: `${S}.photos.title`,
  basics: `${S}.basics.title`,
  offers: `${S}.offers.title`,
  energy: `${S}.energy.title`,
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
  // ADR-777 §8.94.11 — η ενότητα ΠΕΑ μόνο όπου τίθεται η ερώτηση (ο ΕΝΑΣ κριτής, ανοιχτές διαθέσεις).
  const subject = {
    type: facts.property.type,
    offerKinds: facts.property.offers.filter(isOpenOffer).map((offer) => offer.kind),
  };
  return OWNER_LISTING_EDIT_SECTION_IDS.filter((id) => ownerListingSectionApplies(id, subject)).map((id) => ({
    id,
    label: ownerListingSectionLabel(id, t),
    summary: ownerListingSectionSummary(id, ownerListingSummarySourceOf(facts.property), t),
    attentionLabel: attentionSections.has(id) ? attentionLabel : undefined,
    group,
  }));
}
