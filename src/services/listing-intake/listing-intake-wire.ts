/**
 * @fileoverview **Η γραμμή προς το μοντέλο** (ADR-960 Φ2) — το strict JSON schema της απάντησης και η ανάγνωσή της.
 * Καθαρό: καμία κλήση, κανένα κλειδί.
 * @related ADR-960 §4 Α2/Α3/Α5 · `lib/owner-property/listing-intake-proposal.ts` (το λεξιλόγιο) ·
 *   `./listing-intake-grounding.ts` (η επαλήθευση τεκμηρίου)
 * @module services/listing-intake/listing-intake-wire
 *
 * 🔑 **Το σχήμα ΠΑΡΑΓΕΤΑΙ, δεν γράφεται με το χέρι**: πεδία από το `LISTING_INTAKE_FIELDS`, είδη από το `PROPERTY_TYPES`,
 * διαθέσεις από το `OFFER_KINDS`, στάθμες από το `FLOOR_KIND_VALUES`. Νέο είδος ακινήτου ⇒ το μοντέλο το μαθαίνει χωρίς
 * αλλαγή εδώ· νέο πεδίο στη λίστα ⇒ ο πίνακας `Record` κάτω δεν μεταγλωττίζεται χωρίς απάντηση.
 *
 * 🔑 **Το μοντέλο ΔΕΝ δηλώνει βεβαιότητα**: δίνει τιμή, **απόσπασμα** του κειμένου και **βάση** (`stated` = ειπώθηκε ·
 * `implied` = συνάγεται). Η βεβαιότητα που λέει ένα LLM για τον εαυτό του είναι κακώς βαθμονομημένη· την υπολογίζει
 * ο server από το αν το απόσπασμα **υπάρχει** (`listing-intake-grounding`).
 *
 * ⛔ Κανένα πεδίο κλάσης ΠΕΑ (Α3) και κανένα σημείο χάρτη (Α5): το σχήμα **δεν** τα έχει, άρα το μοντέλο δεν μπορεί να
 * τα επιστρέψει.
 */

import { PROPERTY_TYPES, isCanonicalPropertyType } from '@/constants/property-types';
import { floorRefKey, floorRefOf, type FloorRef } from '@/lib/floor/floor-ref';
import {
  LISTING_INTAKE_FIELDS,
  type IntakeCandidate,
  type ListingIntakeField,
} from '@/lib/owner-property/listing-intake-proposal';
import { isPlainRecord } from '@/lib/type-guards';
import { OFFER_KINDS, isOfferKind, type OfferKind } from '@/types/property-offers';
import { FLOOR_KIND_VALUES, isFloorKind } from '@/utils/floor-naming';

// ============================================================================
// 1. ΤΟ ΣΧΗΜΑ
// ============================================================================

export const LISTING_INTAKE_SCHEMA_NAME = 'listing_intake';

/** `stated` = ο άνθρωπος το είπε · `implied` = συνάγεται από ό,τι είπε (π.χ. «τριάρι» ⇒ υπνοδωμάτια). */
export const INTAKE_BASES = ['stated', 'implied'] as const;
export type IntakeBasis = (typeof INTAKE_BASES)[number];

type JsonSchema = Readonly<Record<string, unknown>>;

const nullable = (schema: JsonSchema): JsonSchema => ({ anyOf: [schema, { type: 'null' }] });

const FLOOR_LEVEL_SCHEMA: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['number', 'kind'],
  properties: {
    number: { type: ['integer', 'null'] },
    kind: nullable({ type: 'string', enum: [...FLOOR_KIND_VALUES] }),
  },
};

/** Η μορφή της **τιμής** ανά πεδίο. `Record` ⇒ πεδίο χωρίς γραμμή εδώ δεν μεταγλωττίζεται. */
const VALUE_SCHEMAS: Readonly<Record<ListingIntakeField, JsonSchema>> = {
  title: { type: 'string' },
  type: { type: 'string', enum: [...PROPERTY_TYPES] },
  areaSqm: { type: 'number' },
  floorLevel: FLOOR_LEVEL_SCHEMA,
  unitNumber: { type: 'string' },
  bedrooms: { type: 'integer' },
  offerKinds: { type: 'array', items: { type: 'string', enum: [...OFFER_KINDS] } },
  askingPrice: { type: 'number' },
  rentPrice: { type: 'number' },
  nightlyRate: { type: 'number' },
  placeQuery: { type: 'string' },
};

function answerSchema(field: ListingIntakeField): JsonSchema {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['value', 'quote', 'basis'],
    properties: {
      value: nullable(VALUE_SCHEMAS[field]),
      quote: { type: ['string', 'null'] },
      basis: { type: 'string', enum: [...INTAKE_BASES] },
    },
  };
}

/** Το strict schema (Structured Outputs: όλα `required`, η απουσία εκφράζεται ως `null`). */
export function listingIntakeJsonSchema(): Record<string, unknown> {
  return {
    type: 'object',
    additionalProperties: false,
    required: [...LISTING_INTAKE_FIELDS],
    properties: Object.fromEntries(LISTING_INTAKE_FIELDS.map((field) => [field, answerSchema(field)])),
  };
}

// ============================================================================
// 2. Η ΑΝΑΓΝΩΣΗ — ό,τι δεν ταιριάζει στο σχήμα πέφτει, ποτέ δεν «διορθώνεται»
// ============================================================================

/** Μία απάντηση του μοντέλου, πριν την επαλήθευση τεκμηρίου. Η τιμή μένει ακατέργαστη ως τον αναγνώστη του πεδίου. */
export interface ListingIntakeAnswer {
  readonly field: ListingIntakeField;
  readonly value: unknown;
  readonly quote: string | null;
  readonly basis: IntakeBasis;
}

function isIntakeBasis(value: unknown): value is IntakeBasis {
  return typeof value === 'string' && (INTAKE_BASES as readonly string[]).includes(value);
}

function answerOf(field: ListingIntakeField, raw: unknown): ListingIntakeAnswer | null {
  if (!isPlainRecord(raw) || raw.value === null || raw.value === undefined || !isIntakeBasis(raw.basis)) return null;
  const quote = typeof raw.quote === 'string' && raw.quote.trim() !== '' ? raw.quote : null;
  return { field, value: raw.value, quote, basis: raw.basis };
}

/** Η απάντηση του μοντέλου → απαντήσεις ανά πεδίο. Μη αναγνωρίσιμο σώμα ⇒ καμία (ποτέ εξαίρεση). */
export function parseListingIntakeAnswers(payload: unknown): ListingIntakeAnswer[] {
  if (!isPlainRecord(payload)) return [];
  const answers: ListingIntakeAnswer[] = [];
  for (const field of LISTING_INTAKE_FIELDS) {
    const answer = answerOf(field, payload[field]);
    if (answer !== null) answers.push(answer);
  }
  return answers;
}

// ============================================================================
// 3. ΤΙΜΗ ΜΟΝΤΕΛΟΥ → ΤΙΜΗ ΦΟΡΜΑΣ — ανά πεδίο, με τον τύπο της φόρμας
// ============================================================================

/** Ό,τι κοινό έχει κάθε υποψήφια — το συμπληρώνει η επαλήθευση τεκμηρίου. */
export type IntakeCandidateEnvelope = Pick<IntakeCandidate, 'source' | 'confidence' | 'evidence'>;

const textOf = (raw: unknown): string | null => (typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : null);
const finiteOf = (raw: unknown): number | null => (typeof raw === 'number' && Number.isFinite(raw) ? raw : null);

function offerKindsOf(raw: unknown): OfferKind[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || !raw.every(isOfferKind)) return null;
  return [...new Set(raw)];
}

/** `{ number, kind }` → το **ένα** κλειδί στάθμης της φόρμας (`floorRefKey`). Επώνυμη στάθμη χωρίς αριθμό επιτρέπεται. */
function floorLevelOf(raw: unknown): string | null {
  if (!isPlainRecord(raw)) return null;
  const kind = isFloorKind(raw.kind) ? raw.kind : null;
  const numbered = floorRefOf(typeof raw.number === 'number' ? raw.number : null, kind);
  const named: FloorRef | null = kind !== null && kind !== 'standard' ? { number: null, kind } : null;
  const ref = numbered ?? named;
  return ref === null ? null : floorRefKey(ref);
}

type CandidateReaders = {
  readonly [K in ListingIntakeField]: (
    raw: unknown,
    envelope: IntakeCandidateEnvelope,
  ) => Extract<IntakeCandidate, { readonly field: K }> | null;
};

/** `null` = η τιμή δεν έχει τη μορφή του πεδίου. Τα **όρια** (θετικό εμβαδόν κ.λπ.) τα κρίνει μόνο η πύλη γραφής (Φ1). */
const CANDIDATE_READERS: CandidateReaders = {
  title: (raw, envelope) => withValue(textOf(raw), (value) => ({ ...envelope, field: 'title', value })),
  type: (raw, envelope) =>
    withValue(isCanonicalPropertyType(raw) ? raw : null, (value) => ({ ...envelope, field: 'type', value })),
  areaSqm: (raw, envelope) => withValue(finiteOf(raw), (value) => ({ ...envelope, field: 'areaSqm', value })),
  floorLevel: (raw, envelope) => withValue(floorLevelOf(raw), (value) => ({ ...envelope, field: 'floorLevel', value })),
  unitNumber: (raw, envelope) => withValue(textOf(raw), (value) => ({ ...envelope, field: 'unitNumber', value })),
  bedrooms: (raw, envelope) => withValue(finiteOf(raw), (value) => ({ ...envelope, field: 'bedrooms', value })),
  offerKinds: (raw, envelope) => withValue(offerKindsOf(raw), (value) => ({ ...envelope, field: 'offerKinds', value })),
  askingPrice: (raw, envelope) => withValue(finiteOf(raw), (value) => ({ ...envelope, field: 'askingPrice', value })),
  rentPrice: (raw, envelope) => withValue(finiteOf(raw), (value) => ({ ...envelope, field: 'rentPrice', value })),
  nightlyRate: (raw, envelope) => withValue(finiteOf(raw), (value) => ({ ...envelope, field: 'nightlyRate', value })),
  placeQuery: (raw, envelope) => withValue(textOf(raw), (value) => ({ ...envelope, field: 'placeQuery', value })),
};

function withValue<V, C>(value: V | null, build: (value: V) => C): C | null {
  return value === null ? null : build(value);
}

/** Μία απάντηση → υποψήφια της φόρμας, ή `null` αν η τιμή δεν έχει τη μορφή του πεδίου. */
export function intakeCandidateOf(answer: ListingIntakeAnswer, envelope: IntakeCandidateEnvelope): IntakeCandidate | null {
  return CANDIDATE_READERS[answer.field](answer.value, envelope);
}
