/**
 * @fileoverview **Η ΠΡΟΤΑΣΗ «Δώσε μας ό,τι έχεις»** (ADR-960 Φ1) — λεξιλόγιο και τύποι· καμία λογική, καμία εγγραφή.
 * @related ADR-960 §4 (Α1–Α8) · `./listing-intake-merge.ts` (η συγχώνευση) · `./owner-property-form-values.ts` (η φόρμα) ·
 *   `lib/energy-certificate/pea-proposal.ts` (το πρότυπο «πρόταση → άνθρωπος»)
 * @module lib/owner-property/listing-intake-proposal
 *
 * 🔑 **Πρόταση, ποτέ εγγραφή (Α2)**: κάθε πηγή (κείμενο · φωνή · έγγραφο · φωτογραφία) δίνει **υποψήφιες** τιμές για
 * πεδία της **ίδιας** φόρμας. Ο άνθρωπος βλέπει «τρέχον → προτεινόμενο» και αποδέχεται ανά πεδίο· η αποδοχή περνά από
 * τον ίδιο δρόμο με το χέρι και γίνεται **δική του δήλωση** (`declared`, Ε1). Η πρόταση ζει **δίπλα** στη φόρμα (Α4).
 *
 * 🔑 **Οι τιμές ΔΕΝ ξαναπεριγράφονται εδώ**: ο τύπος κάθε υποψήφιας παράγεται από το `OwnerPropertyFormValues[K]`.
 * Πεδίο που αλλάζει τύπο στη φόρμα αλλάζει και εδώ, χωρίς δεύτερη αλήθεια.
 */

import type { OwnerPropertyFormParsed, OwnerPropertyFormValues } from './owner-property-form-values';

// ============================================================================
// 1. ΤΑ ΠΕΔΙΑ — κλειστή λίστα, κλειδιά της φόρμας
// ============================================================================

/**
 * **Τι επιτρέπεται να προτείνει η προσυμπλήρωση** — μόνο ό,τι ρωτά η `/offers/new` (Α6, ADR-842 Α2).
 *
 * ⛔ **Όχι `energy`** (Α3): η κλάση ΠΕΑ προκύπτει **μόνο** από πιστοποιητικό. Ένα ΠΕΑ που ανέβηκε δρομολογείται στην
 * υπάρχουσα εισαγωγή ({@link ListingIntakeProposal.peaFileIds}), ποτέ ως υποψήφια τιμή.
 * ⛔ **Όχι `placePoint` / `placeRef` / `placeAreaId`** (Α5): ένα όνομα περιοχής δεν είναι θέση. Προτείνεται μόνο το
 * **κείμενο αναζήτησης**· την πινέζα τη βάζει ο άνθρωπος.
 * ⏳ Η `description` μπαίνει στη Φ6, **μαζί** με το πεδίο της φόρμας (δεν δηλώνεται κλειδί που δεν υπάρχει).
 *
 * ⚠️ Το `satisfies` κάνει κλειδί που **δεν** είναι της φόρμας να μη μεταγλωττίζεται.
 */
export const LISTING_INTAKE_FIELDS = [
  'title',
  'type',
  'areaSqm',
  'floorLevel',
  'unitNumber',
  'bedrooms',
  'offerKinds',
  'askingPrice',
  'rentPrice',
  'nightlyRate',
  'placeQuery',
] as const satisfies readonly (keyof OwnerPropertyFormValues)[];

export type ListingIntakeField = (typeof LISTING_INTAKE_FIELDS)[number];

/** Ζωντανός φρουρός για τιμές που έρχονται από έξω (απάντηση μοντέλου, JSON). */
export function isListingIntakeField(value: unknown): value is ListingIntakeField {
  return typeof value === 'string' && (LISTING_INTAKE_FIELDS as readonly string[]).includes(value);
}

// ============================================================================
// 2. ΟΙ ΠΗΓΕΣ — και ποια νικά όταν διαφωνούν (Α7)
// ============================================================================

/**
 * **Από πού ήρθε η υποψήφια** — ο άνθρωπος βλέπει «από το κείμενό σας» · «από το ΠΕΑ» · «από φωτογραφία 3».
 * Το `fileId` δείχνει το αρχείο που ανέβηκε, ώστε η οθόνη να το ανοίγει δίπλα στην πρόταση.
 */
export type IntakeSource =
  | { readonly kind: 'text' }
  | { readonly kind: 'voice' }
  | { readonly kind: 'document'; readonly fileId: string }
  | { readonly kind: 'photo'; readonly fileId: string };

export type IntakeSourceKind = IntakeSource['kind'];

/**
 * **Έγγραφα > φωτογραφίες > κείμενο = φωνή** (Α7). Το έγγραφο είναι γραμμένο από τρίτο με ευθύνη· η φωτογραφία
 * δείχνει, δεν μετρά· κείμενο και φωνή είναι **η ίδια** δήλωση του ανθρώπου με άλλο μέσο, άρα **ισοβαθμούν**.
 *
 * 🔑 Η κατάταξη αποφασίζει μόνο **ποια προτείνεται πρώτη** — ποτέ δεν κρύβει τη διαφωνία (`sourcesDisagree`).
 */
const INTAKE_SOURCE_RANK = {
  document: 3,
  photo: 2,
  text: 1,
  voice: 1,
} as const satisfies Record<IntakeSourceKind, number>;

export function intakeSourceRank(source: IntakeSource): number {
  return INTAKE_SOURCE_RANK[source.kind];
}

// ============================================================================
// 3. Η ΥΠΟΨΗΦΙΑ — ό,τι παράγει κάθε εξαγωγέας (Φ2 κείμενο/φωνή · Φ4 φωτογραφίες)
// ============================================================================

interface IntakeCandidateBase {
  readonly source: IntakeSource;
  /** 0..1 — πόσο σίγουρος είναι ο εξαγωγέας. Εκτός εύρους ⇒ η υποψήφια απορρίπτεται στη συγχώνευση. */
  readonly confidence: number;
  /** Το απόσπασμα ή ο λόγος («…95 τ.μ.…»), για να δει ο άνθρωπος **γιατί**. `null` όταν δεν υπάρχει. */
  readonly evidence: string | null;
}

/**
 * Μία υποψήφια τιμή για **ένα** πεδίο. Διακριτή ένωση ανά πεδίο ⇒ ο εξαγωγέας δεν μπορεί να δώσει κείμενο στο
 * εμβαδόν ή αριθμό στις διαθέσεις.
 */
export type IntakeCandidate = {
  readonly [K in ListingIntakeField]: IntakeCandidateBase & {
    readonly field: K;
    readonly value: OwnerPropertyFormValues[K];
  };
}[ListingIntakeField];

// ============================================================================
// 4. Η ΠΡΟΤΑΣΗ — ανά πεδίο, με τις διαφωνίες ορατές
// ============================================================================

/**
 * - `fill` — η φόρμα είναι **κενή** σε αυτό το πεδίο· η πρόταση το γεμίζει αν ο άνθρωπος πατήσει.
 * - `matches` — η πρόταση **συμφωνεί** με ό,τι έγραψε ήδη· επιβεβαίωση, όχι αλλαγή.
 * - `conflicts-with-you` — ο άνθρωπος έχει γράψει **άλλο**. Ποτέ σιωπηλή αντικατάσταση (Α2, `outranksForAttribute`).
 */
export const INTAKE_FIELD_STATUSES = ['fill', 'matches', 'conflicts-with-you'] as const;
export type IntakeFieldStatus = (typeof INTAKE_FIELD_STATUSES)[number];

/** Τιμή **μετά** την κανονικοποίηση της φόρμας (π.χ. `"95"` → `95`) — αυτή συγκρίνεται και αυτή εφαρμόζεται. */
export type IntakeFieldValue = OwnerPropertyFormParsed[ListingIntakeField];

/** Μία υποψήφια που πέρασε τον κριτή, με την κανονικοποιημένη τιμή της. */
export interface JudgedIntakeCandidate {
  readonly candidate: IntakeCandidate;
  readonly value: IntakeFieldValue;
}

export interface IntakeFieldProposal {
  readonly field: ListingIntakeField;
  readonly status: IntakeFieldStatus;
  /** Η προτεινόμενη: ισχυρότερη πηγή, μετά μεγαλύτερη βεβαιότητα. */
  readonly suggested: JudgedIntakeCandidate;
  /** Ό,τι έχει τώρα η φόρμα (κανονικοποιημένο). */
  readonly current: IntakeFieldValue;
  /** **Όλες** οι έγκυρες υποψήφιες, ταξινομημένες — η οθόνη δείχνει τις διαφωνούσες πηγές δίπλα-δίπλα (Α7). */
  readonly candidates: readonly JudgedIntakeCandidate[];
  /** Δύο πηγές λένε **άλλο** για το ίδιο πεδίο ⇒ ο άνθρωπος βλέπει και τις δύο. Καμία σιωπηλή επιλογή. */
  readonly sourcesDisagree: boolean;
}

export interface ListingIntakeProposal {
  /** Ανά πεδίο· πεδίο χωρίς καμία έγκυρη υποψήφια **λείπει** (δεν υπάρχει «κενή πρόταση»). */
  readonly fields: Partial<Readonly<Record<ListingIntakeField, IntakeFieldProposal>>>;
  /** Έγγραφα που αναγνωρίστηκαν ως ΠΕΑ ⇒ στην **υπάρχουσα** εισαγωγή (Α3). Χωρίς διπλά, ταξινομημένα. */
  readonly peaFileIds: readonly string[];
}
