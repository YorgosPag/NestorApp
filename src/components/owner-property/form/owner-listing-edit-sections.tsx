'use client';

/**
 * @fileoverview **Οι ενότητες της αγγελίας** — ΕΝΑ μητρώο: ποια πεδία ζωγραφίζει κάθε ενότητα, ποιοι στόχοι βαθέος
 * συνδέσμου, ποια πεδία της φόρμας και ποια εμπόδια/παραβιάσεις της ανήκουν.
 * @related ADR-946 §3.4 (επεξεργασία ανά ενότητα) · ADR-842 §7.7.7 (στόχοι πληρότητας) · ADR-953 (αποθήκευση diff)
 * @module components/owner-property/form/owner-listing-edit-sections
 *
 * 🔑 **Μία πηγή, δύο καταναλωτές**: η σελίδα της αγγελίας (μία ενότητα τη φορά, Airbnb Listings tab) και η φόρμα
 *   δημιουργίας (όλες, με τη σειρά {@link OWNER_LISTING_CREATION_ORDER}). Μια δεύτερη λίστα πεδίων «για την
 *   επεξεργασία» θα απέκλινε την πρώτη μέρα που προστίθεται πεδίο.
 * 🔴 **Οι αντιστοιχίσεις είναι ΟΛΙΚΕΣ** (`Record` πάνω σε κλειστά σύνολα): νέο πεδίο φόρμας, νέος στόχος ή νέα
 *   παραβίαση **χωρίς ενότητα δεν μεταγλωττίζεται**. Αλλιώς ένα εμπόδιο θα μπλόκαρε την αποθήκευση χωρίς να λέει πού
 *   διορθώνεται.
 */

import React from 'react';

import type { DraftFormValidation } from '@/lib/forms/draft-validation';
import {
  OWNER_PROPERTY_FORM_BLOCKERS,
  type OwnerPropertyFormBlocker,
  type OwnerPropertyFormValues,
} from '@/lib/owner-property/owner-property-form-values';
import { parseOfferFormTarget, type OfferFormTarget } from '@/lib/owner-property/owner-property-routes';
import { isOwnerPropertyInvariant, type OwnerPropertyInvariant } from '@/types/owner-property-invariants';
import { raisesEnergyCertificateQuestion, type EnergyCertificateSubject } from '@/lib/energy-certificate/energy-certificate';

import { offerFormTargetProps } from './offer-form-target-focus';
// ADR-777 §8.94.11 — η ενότητα ΠΕΑ πίσω από όριο κώδικα, μέσω του ΙΔΙΟΥ εργοστασίου (ADR-744 §27): κώδικας + κείμενα μαζί.
import { LazyOwnerPropertyEnergyField } from './owner-listing-section-surfaces';
import { OwnerPropertyDossierField } from './OwnerPropertyDossierField';
import { OwnerBasicsFields, OwnerIdentityFields, OwnerOffersField } from './OwnerPropertyFields';
import { OwnerPropertyMediaField } from './OwnerPropertyMediaField';
import { OwnerPropertyPlaceField } from './OwnerPropertyPlaceField';

/** Η σειρά της σελίδας αγγελίας: οι φωτογραφίες πρώτες, όπως στον επεξεργαστή του Airbnb. */
export const OWNER_LISTING_EDIT_SECTION_IDS = ['photos', 'basics', 'offers', 'energy', 'place'] as const;
export type OwnerListingEditSectionId = (typeof OWNER_LISTING_EDIT_SECTION_IDS)[number];

/** Η σειρά της φόρμας δημιουργίας — η **σημερινή**· αλλάζει στη Φ3 (βήματα). */
// ⚡ Το ΠΕΑ **μετά** τις διαθέσεις (ADR-777 §8.94.11): το αν τίθεται η ερώτηση το κρίνουν είδος ΚΑΙ διαθέσεις.
export const OWNER_LISTING_CREATION_ORDER: readonly OwnerListingEditSectionId[] = ['basics', 'offers', 'energy', 'place', 'photos'];

/**
 * **Ισχύει αυτή η ενότητα για την αγγελία;** — ο ΕΝΑΣ κριτής για βήματα δημιουργίας, φόρμα και λίστα της σελίδας.
 * Μόνο το ΠΕΑ είναι υπό όρο: η γη και οι διαθέσεις χωρίς ΠΕΑ δεν σηκώνουν την ερώτηση (`raisesEnergyCertificateQuestion`).
 */
export function ownerListingSectionApplies(id: OwnerListingEditSectionId, subject: EnergyCertificateSubject): boolean {
  return id !== 'energy' || raisesEnergyCertificateQuestion(subject);
}

export function isOwnerListingEditSection(id: string): id is OwnerListingEditSectionId {
  return (OWNER_LISTING_EDIT_SECTION_IDS as readonly string[]).includes(id);
}

const SECTION_OF_TARGET: Readonly<Record<OfferFormTarget, OwnerListingEditSectionId>> = {
  title: 'basics',
  type: 'basics',
  areaSqm: 'basics',
  bedrooms: 'basics',
  media: 'photos',
  place: 'place',
  energy: 'energy',
  offers: 'offers',
};

/** Η ενότητα όπου ζει ο στόχος ενός βαθέος συνδέσμου (`?edit=…`) ή μιας πρότασης του δείκτη πληρότητας. */
export function sectionOfTarget(target: OfferFormTarget): OwnerListingEditSectionId {
  return SECTION_OF_TARGET[target];
}

/** Η ενότητα κάθε πεδίου της φόρμας — για τα `malformed` (ονόματα πεδίων). */
const SECTION_OF_FIELD: Readonly<Record<keyof OwnerPropertyFormValues, OwnerListingEditSectionId>> = {
  title: 'basics',
  type: 'basics',
  areaSqm: 'basics',
  floorLevel: 'basics',
  unitNumber: 'basics',
  bedrooms: 'basics',
  offerKinds: 'offers',
  askingPrice: 'offers',
  rentPrice: 'offers',
  exchangePercentage: 'offers',
  nightlyRate: 'offers',
  minNights: 'offers',
  maxGuests: 'offers',
  petsAccepts: 'offers',
  maxPets: 'offers',
  petFeeAmount: 'offers',
  petFeePer: 'offers',
  placeAnswer: 'place',
  placeQuery: 'place',
  placePoint: 'place',
  placeAccuracy: 'place',
  placeRef: 'place',
  placeAreaId: 'place',
  energy: 'energy',
  media: 'photos',
  publishedFileIds: 'photos',
  publishedFileFocalPoints: 'photos',
  publishedFileCaptureSpots: 'photos',
  publishedFileFloorplanNorth: 'photos',
  publishedFileCaptions: 'photos',
};

const SECTION_OF_BLOCKER: Readonly<Record<OwnerPropertyFormBlocker, OwnerListingEditSectionId>> = {
  'place-unresolved': 'place',
};

const SECTION_OF_INVARIANT: Readonly<Record<OwnerPropertyInvariant, OwnerListingEditSectionId>> = {
  'no-live-offer': 'offers',
  'duplicate-offer-kind': 'offers',
  'offer-amount-missing': 'offers',
  'exchange-percentage-out-of-range': 'offers',
  'short-lease-min-nights-invalid': 'offers',
  'short-lease-max-guests-invalid': 'offers',
  'short-lease-max-pets-invalid': 'offers',
  'short-lease-pet-fee-invalid': 'offers',
  'exchange-requires-land': 'offers',
  'short-lease-requires-dwelling': 'offers',
  'type-missing': 'basics',
  'area-not-positive': 'basics',
  'title-missing': 'basics',
  'bedrooms-negative': 'basics',
  'energy-class-missing': 'energy',
};

function isFormBlocker(value: string): value is OwnerPropertyFormBlocker {
  return (OWNER_PROPERTY_FORM_BLOCKERS as readonly string[]).includes(value);
}

function isFormField(value: string): value is keyof OwnerPropertyFormValues {
  return Object.hasOwn(SECTION_OF_FIELD, value);
}

/**
 * **Πού ζει ΜΙΑ έλλειψη** — η ενότητα, και όπου υπάρχει, το πεδίο ({@link OfferFormTarget}) για εστίαση.
 * `target: null` ⇒ η έλλειψη αφορά την ενότητα ως όλον (π.χ. «καμία διάθεση»): αρκεί να ανοίξει εκείνη.
 */
export interface OwnerListingIssueLocation {
  readonly section: OwnerListingEditSectionId;
  readonly target: OfferFormTarget | null;
}

/** Το πεδίο κάθε αντίφασης που **έχει** ένα πεδίο· οι υπόλοιπες ανήκουν σε όλη την ενότητα. */
const TARGET_OF_INVARIANT: Readonly<Partial<Record<OwnerPropertyInvariant, OfferFormTarget>>> = {
  'type-missing': 'type',
  'area-not-positive': 'areaSqm',
  'title-missing': 'title',
  'bedrooms-negative': 'bedrooms',
};

/** Οι ενότητες που είναι **ένα** πεδίο: εκεί η εστίαση πηγαίνει στο πεδίο τους, όποια κι αν είναι η έλλειψη. */
const TARGET_OF_SECTION: Readonly<Partial<Record<OwnerListingEditSectionId, OfferFormTarget>>> = {
  photos: 'media',
  place: 'place',
  energy: 'energy',
};

function located(section: OwnerListingEditSectionId, target: OfferFormTarget | null): OwnerListingIssueLocation {
  return { section, target: target ?? TARGET_OF_SECTION[section] ?? null };
}

/**
 * **Σε ποια ενότητα — και σε ποιο πεδίο — ανήκει αυτή η έλλειψη;** `null` ⇒ σε καμία ενότητα αγγελίας.
 *
 * 🔑 **Ένας χάρτης για όλους**: το «λείπει κάτι εκεί» της επεξεργασίας ανά ενότητα ({@link sectionsWithIssues}), τα
 * σήματα των βημάτων και οι σύνδεσμοι της λίστας ελλείψεων (ADR-959 §4.3) ρωτούν **αυτή** τη συνάρτηση. Τα τρία
 * λεξιλόγια (εμπόδια φόρμας · αντιφάσεις · μονοπάτια σχήματος) είναι ξένα μεταξύ τους, άρα η σειρά δεν κρίνει.
 * ⚠️ Εμπόδια **του περιβάλλοντος** (εντολή γραφείου · ταυτότητα) δεν ανήκουν σε ενότητα αγγελίας ⇒ `null`.
 */
export function issueLocation(issue: string): OwnerListingIssueLocation | null {
  if (isFormBlocker(issue)) return located(SECTION_OF_BLOCKER[issue], null);
  if (isOwnerPropertyInvariant(issue)) return located(SECTION_OF_INVARIANT[issue], TARGET_OF_INVARIANT[issue] ?? null);
  // `media.0.url` ⇒ `media`: το σχήμα αναφέρει μονοπάτι, η ενότητα ανήκει στο πρώτο του κομμάτι.
  const field = issue.split('.')[0] ?? '';
  return isFormField(field) ? located(SECTION_OF_FIELD[field], parseOfferFormTarget(field)) : null;
}

/**
 * **Ποιες ενότητες έχουν κάτι που εμποδίζει την αποθήκευση** — με τη σειρά της σελίδας.
 *
 * ⚠️ Εμπόδια **του περιβάλλοντος** (εντολή γραφείου · ταυτότητα) δεν ανήκουν σε καμία ενότητα αγγελίας και δεν
 *   εμφανίζονται εδώ· τα λέει ήδη η λίστα της φόρμας ({@link FormIssues}).
 */
export function sectionsWithIssues(
  validation: DraftFormValidation<unknown, string, string>,
): readonly OwnerListingEditSectionId[] {
  if (validation.kind === 'ready') return [];
  const issues = [...validation.blockers, ...validation.violations, ...validation.malformed];
  const owners = new Set(issues.map((issue) => issueLocation(issue)?.section));
  return OWNER_LISTING_EDIT_SECTION_IDS.filter((id) => owners.has(id));
}

/** Ό,τι χρειάζονται τα πεδία μιας ενότητας από τη φόρμα που τα φιλοξενεί. */
export interface OwnerListingFieldsContext {
  readonly authorUserId: string | null;
  /** Η ταυτότητα της αγγελίας (στην επεξεργασία **είναι** η αποθηκευμένη). */
  readonly draftId: string;
  /** Ο φάκελος της αγγελίας· `null` ⇒ το παλιό `media[]` (ADR-866 Φ1.3β, dual-read). */
  readonly dossierId: string | null;
  /** Ο φάκελος υπάρχει ήδη στον διακομιστή (επεξεργασία) ή γεννιέται με την αγγελία (δημιουργία). */
  readonly dossierExists: boolean;
  /** Φόρμα του γραφείου (ADR-846 Φάση 6): το ακροατήριο της δηλωμένης κάλυψης. */
  readonly brokered: boolean;
}

/**
 * 🔴 **DUAL-READ ΣΤΗΝ ΟΘΟΝΗ, ΟΠΩΣ ΚΑΙ ΣΤΟΝ ΔΙΑΚΟΜΙΣΤΗ** (ADR-866 §2.11.2 Δ4 · Φ1.3β Β6). Ο διακόπτης είναι **η ύπαρξη
 * φακέλου** — ο ίδιος που κρίνει και το `ownerListingMediaSources`. ⚠️ Δύο ρητά μονοπάτια, όχι ένα με σημαία: το
 * παλιό πεδίο ανεβάζει σε **άλλον κάδο**, με **άλλο** λεξιλόγιο και **άλλη** αυθεντία σειράς.
 */
function PhotosFields({ context }: { readonly context: OwnerListingFieldsContext }): React.ReactElement {
  return (
    <div {...offerFormTargetProps('media')}>
      {context.dossierId === null ? (
        <OwnerPropertyMediaField authorUserId={context.authorUserId} ownerPropertyId={context.draftId} />
      ) : (
        <OwnerPropertyDossierField
          authorUserId={context.authorUserId}
          dossierId={context.dossierId}
          dossierExists={context.dossierExists}
        />
      )}
    </div>
  );
}

/** Τα πεδία **μίας** ενότητας. */
export function OwnerListingSectionFields({
  sectionId,
  context,
}: {
  readonly sectionId: OwnerListingEditSectionId;
  readonly context: OwnerListingFieldsContext;
}): React.ReactElement {
  switch (sectionId) {
    case 'photos':
      return <PhotosFields context={context} />;
    case 'basics':
      return (
        <>
          <OwnerIdentityFields />
          <OwnerBasicsFields />
        </>
      );
    case 'offers':
      return (
        <div {...offerFormTargetProps('offers')}>
          <OwnerOffersField />
        </div>
      );
    case 'energy':
      // ADR-777 §8.94.11 — η «Συμπλήρωση από ΠΕΑ» ζει στον ΦΑΚΕΛΟ (γεννιέται με το πρώτο ανέβασμα) ⇒ και στη δημιουργία.
      return (
        <LazyOwnerPropertyEnergyField
          userId={context.brokered ? null : context.authorUserId}
          dossierId={context.dossierId}
          dossierExists={context.dossierExists}
        />
      );
    case 'place':
      // 🎯 ADR-842 §7.7.8 — στόχος της πρότασης «Θέση στον χάρτη» (`display: contents`: καμία διάταξη).
      return (
        <div {...offerFormTargetProps('place')}>
          <OwnerPropertyPlaceField brokered={context.brokered} />
        </div>
      );
  }
}
