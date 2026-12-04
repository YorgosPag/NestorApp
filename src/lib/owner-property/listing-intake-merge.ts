/**
 * @fileoverview **Υποψήφιες τιμές + φόρμα → ΠΡΟΤΑΣΗ ανά πεδίο** (ADR-960 Φ1) — καθαρή· ποτέ εγγραφή, ποτέ ρολόι.
 * @related ADR-960 §4 · `./listing-intake-proposal.ts` (λεξιλόγιο/τύποι) · `types/owner-property-invariants.ts` (ο κριτής) ·
 *   `lib/property/attribute-provenance.ts` (`outranksForAttribute`)
 * @module lib/owner-property/listing-intake-merge
 *
 * 🔴 **ΚΑΝΕΝΑΣ ΔΕΥΤΕΡΟΣ ΚΡΙΤΗΣ.** Το σχήμα της φόρμας είναι **επιεικές επίτηδες** (δέχεται αρνητικό εμβαδόν και
 * οποιοδήποτε κείμενο ως είδος — τα όρια τα λένε οι κανόνες της οντότητας). Μια υποψήφια του μοντέλου κρίνεται άρα
 * όπως η **πύλη γραφής** κρίνει την αγγελία: εφαρμόζεται σε αντίγραφο της φόρμας, μεταφράζεται με το
 * `ownerPropertyDraftFrom` και περνά από το `ownerPropertyInvariantViolations`. Ό,τι η πύλη θα απέρριπτε, δεν
 * προτείνεται ποτέ — και τα όρια ζουν **μόνο** εκεί.
 *
 * 🔑 **Το AI δεν σβήνει δήλωση ανθρώπου (Α2)**: μη κενή τιμή στη `/offers/new` είναι πάντα δήλωση ανθρώπου (ή αποδεκτή
 * πρόταση, που είναι επίσης `declared`, Ε1). Το αν μια πρόταση (`inferred`) την ξεπερνά το απαντά το
 * `outranksForAttribute` — ο ίδιος κριτής με τα χαρακτηριστικά της αγγελίας. Ισοβαθμία ή χαμηλότερη ⇒ διαφωνία, ορατή.
 */

import type { z } from 'zod';

import { outranksForAttribute } from '@/lib/property/attribute-provenance';
import {
  ownerPropertyInvariantViolations,
  type OwnerPropertyInvariant,
} from '@/types/owner-property-invariants';
import type { OwnerPropertyDraft } from '@/types/owner-property';
import { isOfferKind, type OfferKind } from '@/types/property-offers';

import {
  intakeSourceRank,
  isListingIntakeField,
  LISTING_INTAKE_FIELDS,
  type IntakeCandidate,
  type IntakeFieldProposal,
  type IntakeFieldStatus,
  type IntakeFieldValue,
  type JudgedIntakeCandidate,
  type ListingIntakeField,
  type ListingIntakeProposal,
} from './listing-intake-proposal';
import {
  ownerPropertyDraftFrom,
  ownerPropertyFormSchema,
  type OfferIdentitySource,
  type OwnerPropertyFormValues,
} from './owner-property-form-values';
import { PLACE_QUERY_BOUND_FIELDS, placeQueryInvalidates } from './owner-property-place-form';

// ============================================================================
// 1. Ο ΚΡΙΤΗΣ — η υποψήφια σε αντίγραφο της φόρμας, μέσα από τους κανόνες της οντότητας
// ============================================================================

/** Η δοκιμαστική μετάφραση δεν γράφεται ποτέ· η ταυτότητα διάθεσης δεν φεύγει από αυτή τη συνάρτηση. */
const PROBE_OFFER_SOURCE: OfferIdentitySource = { previous: [], mintOfferId: () => 'intake-probe' };

interface IntakeProbe {
  readonly value: IntakeFieldValue;
  readonly draft: OwnerPropertyDraft;
  readonly violations: readonly OwnerPropertyInvariant[];
}

/** Σε ποια διάθεση ανήκει ένα ποσό — ώστε η τιμή να κρίνεται μόνη της, όχι μαζί με ό,τι λείπει από άλλες διαθέσεις. */
function amountOfferKindOf(field: ListingIntakeField): OfferKind | null {
  switch (field) {
    case 'askingPrice':
      return 'sell';
    case 'rentPrice':
      return 'leaseOut';
    case 'nightlyRate':
      return 'leaseShort';
    default:
      return null;
  }
}

function probeOf(candidate: IntakeCandidate, current: OwnerPropertyFormValues): IntakeProbe | null {
  const amountKind = amountOfferKindOf(candidate.field);
  const form = {
    ...current,
    [candidate.field]: candidate.value,
    ...(amountKind === null ? {} : { offerKinds: [amountKind] }),
  };
  const parsed = ownerPropertyFormSchema.safeParse(form);
  if (!parsed.success) return null;
  const draft = ownerPropertyDraftFrom(parsed.data, PROBE_OFFER_SOURCE);
  return { value: parsed.data[candidate.field], draft, violations: ownerPropertyInvariantViolations(draft) };
}

function isEmptyIntakeValue(value: IntakeFieldValue | undefined): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string') return value.trim() === '';
  return Array.isArray(value) && value.length === 0;
}

const acceptsAmount = (probe: IntakeProbe): boolean => !probe.violations.includes('offer-amount-missing');

/**
 * **Τι λέει ο κριτής για κάθε πεδίο.** `Record` ⇒ νέο πεδίο στη λίστα δεν μεταγλωττίζεται χωρίς απάντηση εδώ.
 * Όπου η μετάφραση κανονικοποιεί σε `null` (όροφος γης · αγνώριστο είδος · άκυρος αριθμός μονάδας), η πρόταση πέφτει.
 */
const INTAKE_FIELD_JUDGES: Readonly<Record<ListingIntakeField, (probe: IntakeProbe) => boolean>> = {
  title: (probe) => !probe.violations.includes('title-missing'),
  type: (probe) => probe.draft.type !== null,
  areaSqm: (probe) => !probe.violations.includes('area-not-positive'),
  floorLevel: (probe) => probe.draft.floor !== null,
  unitNumber: (probe) => probe.draft.unitNumber !== null,
  bedrooms: (probe) => probe.draft.bedrooms !== null && !probe.violations.includes('bedrooms-negative'),
  offerKinds: (probe) => !probe.violations.includes('duplicate-offer-kind'),
  askingPrice: acceptsAmount,
  rentPrice: acceptsAmount,
  nightlyRate: acceptsAmount,
  placeQuery: () => true,
};

function isValidConfidence(confidence: number): boolean {
  return Number.isFinite(confidence) && confidence >= 0 && confidence <= 1;
}

/** Η υποψήφια, κανονικοποιημένη — ή `null` αν η πύλη γραφής θα την απέρριπτε. */
function judgeCandidate(candidate: IntakeCandidate, current: OwnerPropertyFormValues): JudgedIntakeCandidate | null {
  if (!isListingIntakeField(candidate.field) || !isValidConfidence(candidate.confidence)) return null;
  const probe = probeOf(candidate, current);
  if (probe === null || isEmptyIntakeValue(probe.value)) return null;
  return INTAKE_FIELD_JUDGES[candidate.field](probe) ? { candidate, value: probe.value } : null;
}

// ============================================================================
// 2. Η ΣΥΓΧΩΝΕΥΣΗ — ντετερμινιστική, με τις διαφωνίες ορατές
// ============================================================================

/** Ίδια τιμή; Κείμενο χωρίς κενά άκρων· οι διαθέσεις ως **σύνολο** (η σειρά τσεκαρίσματος δεν είναι πληροφορία). */
function sameIntakeValue(a: IntakeFieldValue, b: IntakeFieldValue): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && [...a].sort().join('\u0000') === [...b].sort().join('\u0000');
  }
  if (typeof a === 'string' && typeof b === 'string') return a.trim() === b.trim();
  return a === b;
}

function sourceKeyOf(judged: JudgedIntakeCandidate): string {
  const { source } = judged.candidate;
  return 'fileId' in source ? `${source.kind}:${source.fileId}` : source.kind;
}

/** Ισχυρότερη πηγή → μεγαλύτερη βεβαιότητα → σταθερό κλειδί. Ίδια είσοδος σε άλλη σειρά ⇒ ίδιο αποτέλεσμα. */
function compareJudged(a: JudgedIntakeCandidate, b: JudgedIntakeCandidate): number {
  const byRank = intakeSourceRank(b.candidate.source) - intakeSourceRank(a.candidate.source);
  if (byRank !== 0) return byRank;
  const byConfidence = b.candidate.confidence - a.candidate.confidence;
  if (byConfidence !== 0) return byConfidence;
  const bySource = sourceKeyOf(a).localeCompare(sourceKeyOf(b));
  return bySource !== 0 ? bySource : JSON.stringify(a.value).localeCompare(JSON.stringify(b.value));
}

function statusOf(suggested: IntakeFieldValue, current: IntakeFieldValue): IntakeFieldStatus {
  if (isEmptyIntakeValue(current)) return 'fill';
  if (sameIntakeValue(suggested, current)) return 'matches';
  return outranksForAttribute('inferred', 'declared') ? 'fill' : 'conflicts-with-you';
}

function fieldProposalOf(
  field: ListingIntakeField,
  judged: readonly JudgedIntakeCandidate[],
  current: IntakeFieldValue,
): IntakeFieldProposal | null {
  const candidates = [...judged].sort(compareJudged);
  const suggested = candidates[0];
  if (suggested === undefined) return null;
  return {
    field,
    status: statusOf(suggested.value, current),
    suggested,
    current,
    candidates,
    sourcesDisagree: candidates.some((other) => !sameIntakeValue(other.value, suggested.value)),
  };
}

export interface ListingIntakeInput {
  readonly candidates: readonly IntakeCandidate[];
  /** Η φόρμα **όπως είναι τώρα** (`getValues()`). */
  readonly current: OwnerPropertyFormValues;
  /** Έγγραφα που αναγνωρίστηκαν ως ΠΕΑ (Α3). */
  readonly peaFileIds: readonly string[];
}

/** **Η πρόταση.** Πεδίο χωρίς έγκυρη υποψήφια δεν εμφανίζεται· τίποτα δεν γράφεται στη φόρμα. */
export function listingIntakeProposalOf(input: ListingIntakeInput): ListingIntakeProposal {
  const peaFileIds = [...new Set(input.peaFileIds)].sort();
  const current = ownerPropertyFormSchema.safeParse(input.current);
  if (!current.success) return { fields: {}, peaFileIds };

  const byField = new Map<ListingIntakeField, JudgedIntakeCandidate[]>();
  for (const candidate of input.candidates) {
    const judged = judgeCandidate(candidate, input.current);
    if (judged !== null) byField.set(candidate.field, [...(byField.get(candidate.field) ?? []), judged]);
  }

  const fields: Partial<Record<ListingIntakeField, IntakeFieldProposal>> = {};
  for (const field of LISTING_INTAKE_FIELDS) {
    const proposal = fieldProposalOf(field, byField.get(field) ?? [], current.data[field]);
    if (proposal !== null) fields[field] = proposal;
  }
  return { fields, peaFileIds };
}

// ============================================================================
// 3. Η ΑΠΟΔΟΧΗ — μόνο ό,τι πάτησε ο άνθρωπος, από τον ίδιο δρόμο με το χέρι
// ============================================================================

const intakePatchSchema = ownerPropertyFormSchema.partial();

/** Τιμές προς `setValue` — υποσύνολο της φόρμας, ήδη κανονικοποιημένο. */
export type IntakeFormPatch = z.output<typeof intakePatchSchema>;

/** Ό,τι αλλάζει **πέρα** από τα πεδία που πάτησε ο άνθρωπος — η οθόνη το λέει **πριν** την εφαρμογή. */
export interface IntakeAcceptanceEffects {
  /** Διαθέσεις που επιλέγονται μαζί με το ποσό τους (π.χ. τιμή πώλησης ⇒ «Πώληση»). */
  readonly addedOfferKinds: readonly OfferKind[];
  /** Το σημείο στον χάρτη σβήνεται: ανήκε στο προηγούμενο κείμενο θέσης. */
  readonly clearsPlacePoint: boolean;
}

type IntakeRawPatch = Partial<Record<keyof OwnerPropertyFormValues, unknown>>;

interface IntakeAcceptance {
  readonly raw: IntakeRawPatch;
  readonly effects: IntakeAcceptanceEffects;
}

/** Οι προτεινόμενες τιμές των πεδίων που πάτησε ο άνθρωπος· το `matches` δεν αλλάζει τίποτα. */
function acceptedValuesOf(proposal: ListingIntakeProposal, accepted: readonly ListingIntakeField[]): IntakeRawPatch {
  const raw: IntakeRawPatch = {};
  for (const field of accepted) {
    const fieldProposal = proposal.fields[field];
    if (fieldProposal !== undefined && fieldProposal.status !== 'matches') raw[field] = fieldProposal.suggested.value;
  }
  return raw;
}

/**
 * **Ποσό χωρίς τη διάθεσή του = τιμή σε πεδίο που δεν φαίνεται.** Ο κριτής έκρινε το ποσό μαζί με τη διάθεσή του
 * ({@link amountOfferKindOf})· η αποδοχή την επιλέγει κι εκείνη — ως **ένωση**, ποτέ αφαίρεση επιλογής του ανθρώπου.
 */
function missingAmountKindsOf(raw: IntakeRawPatch, chosen: readonly OfferKind[]): OfferKind[] {
  return LISTING_INTAKE_FIELDS.filter((field) => raw[field] !== undefined)
    .map(amountOfferKindOf)
    .filter((kind): kind is OfferKind => kind !== null && !chosen.includes(kind));
}

function acceptanceOf(
  proposal: ListingIntakeProposal,
  accepted: readonly ListingIntakeField[],
  current: OwnerPropertyFormValues,
): IntakeAcceptance {
  const raw = acceptedValuesOf(proposal, accepted);
  // Οι διαθέσεις που θα ισχύουν: η αποδεκτή πρόταση διαθέσεων, αλλιώς ό,τι έχει ήδη τσεκάρει ο άνθρωπος.
  const chosen = Array.isArray(raw.offerKinds) ? raw.offerKinds.filter(isOfferKind) : current.offerKinds;
  const addedOfferKinds = missingAmountKindsOf(raw, chosen);
  if (addedOfferKinds.length > 0) raw.offerKinds = [...chosen, ...addedOfferKinds];
  const clearsPlacePoint = typeof raw.placeQuery === 'string' && placeQueryInvalidates(current, raw.placeQuery);
  if (typeof raw.placeQuery === 'string') {
    // Αποδοχή θέσης = ο άνθρωπος **δηλώνει** θέση, με δικό του πάτημα· την πινέζα τη βάζει ο ίδιος (Α5).
    raw.placeAnswer = 'declared';
    if (clearsPlacePoint) for (const name of PLACE_QUERY_BOUND_FIELDS) raw[name] = null;
  }
  return { raw, effects: { addedOfferKinds, clearsPlacePoint } };
}

/**
 * **«Αποδοχή όλων»** = μόνο τα κενά πεδία. Ό,τι διαφωνεί με τον άνθρωπο **δεν** μπαίνει ποτέ μαζικά — θέλει δικό του
 * πάτημα.
 */
export function fillableIntakeFieldsOf(proposal: ListingIntakeProposal): ListingIntakeField[] {
  return LISTING_INTAKE_FIELDS.filter((field) => proposal.fields[field]?.status === 'fill');
}

/**
 * **Τα πεδία που αποδέχτηκε ο άνθρωπος → διόρθωση φόρμας.** Το `matches` δεν αλλάζει τίποτα· το `conflicts-with-you`
 * μπαίνει **μόνο** αν το πεδίο ζητήθηκε ρητά. Μαζί και οι συνέπειες ({@link intakeAcceptanceEffectsOf}). Άκυρη
 * συνολικά ⇒ `{}`, ποτέ μισή (όπως το `peaPatchOf`).
 */
export function acceptedIntakePatchOf(
  proposal: ListingIntakeProposal,
  accepted: readonly ListingIntakeField[],
  current: OwnerPropertyFormValues,
): IntakeFormPatch {
  const parsed = intakePatchSchema.safeParse(acceptanceOf(proposal, accepted, current).raw);
  return parsed.success ? parsed.data : {};
}

/** Τι θα αλλάξει **επιπλέον** αν ο άνθρωπος εφαρμόσει αυτά τα πεδία — για να το δει πριν πατήσει. */
export function intakeAcceptanceEffectsOf(
  proposal: ListingIntakeProposal,
  accepted: readonly ListingIntakeField[],
  current: OwnerPropertyFormValues,
): IntakeAcceptanceEffects {
  return acceptanceOf(proposal, accepted, current).effects;
}
