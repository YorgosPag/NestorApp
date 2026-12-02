/**
 * =============================================================================
 * Μητρώο λήξεων — το ΣΥΡΜΑ της απευθείας ανάθεσης του ιδιώτη (ADR-945 §8.4 Φ2β)
 * =============================================================================
 *
 * **Τι στέλνει ο ιδιώτης** για να αναθέσει την έκδοση στον **δικό του** επαγγελματία (όνομα + email, εκτός Nestor), να
 * κρίνει την προσφορά του (§8.4 Φ3α) ή να ακυρώσει, και **τι του απαντά** ο διακομιστής όταν αρνείται. Ο ΕΝΑΣ πίνακας αρνήσεων ({@link OWNER_DIRECT_ERROR_CODES})
 * τον διαβάζουν η πύλη (HTTP) **και** η οθόνη (κλειδί μηνύματος), χωρίς `default` πουθενά.
 *
 * 🔑 **CAS**: το στάδιο που **είδε** ο άνθρωπος (`expectedStage`, `null` = καμία ανοιχτή ανάθεση) ⇒ αλλιώς `stale`.
 * 🔑 **Το προσόν το δηλώνει ο ιδιώτης** (όπως το γραφείο για επαφή του, §27): ο επαγγελματίας δεν έχει βιτρίνα να το
 *    παραγάγει ο διακομιστής. Ο μειωτής κρίνει μόνο ότι το προσόν **εκδίδει** αυτό το είδος (`unqualified`).
 * 🔑 **Η απόφαση για την προσφορά** (`decide`) ταξιδεύει με την αναθεώρηση που **είδε** ο άνθρωπος (`quoteRevision`, §42):
 *    νεότερη αναθεώρηση ⇒ `terms-refused`, ποτέ «ναι» σε τιμή που δεν είδε. Χωρίς αυτήν, η «Σειρά σας» στο `quoted`
 *    (`OWNER_BALL`) θα ήταν κάλεσμα χωρίς κουμπί.
 * 🔒 Ο ιδιώτης δεν δηλώνει ποτέ βιβλίο, κάτοχο, ταυτότητα επαγγελματία ή `invitationId`: τα παράγει ο διακομιστής.
 *
 * **Layering**: leaf — σχήματα και σταθερές, μηδέν I/O.
 *
 * @module lib/document-validity/issuance-owner-direct-request
 */

import { z } from 'zod';

import { ISSUER_QUALIFICATIONS } from '@/config/document-validity/document-issuers';
import { DOCUMENT_KINDS, type DocumentKind } from '@/config/document-validity/document-validity';
import { ISSUANCE_NOTE_MAX, REGISTRY_NUMBER_MAX, type IssuanceAssignmentRecord } from './issuance-assignment';
import { optionalText, quoteRevisionSchema } from './issuance-request';
import type { OwnerBallParty } from './issuance-request-view-model';
import { ISSUANCE_STAGES, type IssuanceStage } from './issuance-stage';

/** Τα όρια του επαγγελματία — όνομα ανθρώπου, διεύθυνση RFC 5321, τηλέφωνο με πρόθεμα και διαχωριστικά. */
export const OWNER_PROFESSIONAL_LIMITS = { nameMax: 160, emailMax: 320, phoneMax: 64 } as const;

const nonEmpty = z.string().trim().min(1);

const target = {
  propertyId: nonEmpty,
  documentKind: z.enum(DOCUMENT_KINDS),
};

/** Ο επαγγελματίας όπως τον δηλώνει ο ιδιώτης — το email **επαληθεύεται**: σε αυτό θα φύγει ο σύνδεσμος. */
const ownerProfessionalBody = z.object({
  name: nonEmpty.max(OWNER_PROFESSIONAL_LIMITS.nameMax),
  email: z.string().trim().max(OWNER_PROFESSIONAL_LIMITS.emailMax).email(),
  phone: optionalText(OWNER_PROFESSIONAL_LIMITS.phoneMax),
});

export const ownerDirectAssignmentBody = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('assign'),
    ...target,
    expectedStage: z.enum(ISSUANCE_STAGES).nullable(),
    professional: ownerProfessionalBody,
    qualification: z.enum(ISSUER_QUALIFICATIONS),
    registryNumber: optionalText(REGISTRY_NUMBER_MAX),
    note: optionalText(ISSUANCE_NOTE_MAX),
    /** §29 — ο σύνδεσμος ζητά **και** κωδικό που λέει ο ιδιώτης τηλεφωνικά. Λείπει ⇒ `true` (η ασφαλής προεπιλογή, όπως §28). */
    requireAccessCode: z.boolean().default(true),
    /** §31 — αυτόματες υπενθυμίσεις αν δεν απαντήσει· ξεκινούν **μόνο** αν το μήνυμα έφυγε. */
    sendReminders: z.boolean().default(true),
  }),
  /** §42 — δεκτή ή όχι **η αναθεώρηση που είδε**· επιτρέπεται μόνο από `quoted` (ο μειωτής το κρίνει). */
  z.object({
    action: z.literal('decide'),
    ...target,
    outcome: z.enum(['approved', 'rejected']),
    quoteRevision: quoteRevisionSchema,
    note: optionalText(ISSUANCE_NOTE_MAX),
  }),
  z.object({ action: z.literal('cancel'), ...target, expectedStage: z.enum(ISSUANCE_STAGES) }),
]);

export type OwnerDirectAssignmentBody = z.infer<typeof ownerDirectAssignmentBody>;
/** Ό,τι **στέλνει** ο πελάτης — πριν από τις προεπιλογές του σχήματος (`requireAccessCode` · `sendReminders`). */
export type OwnerDirectAssignmentInput = z.input<typeof ownerDirectAssignmentBody>;

/** Ο επαγγελματίας όπως τον **δήλωσε** ο ίδιος ο ιδιώτης («οι επαγγελματίες μου») — δικά του δεδομένα, κανένα ξένο. */
export interface OwnerDirectProfessionalView {
  readonly name: string;
  readonly email: string;
  readonly phone: string | null;
}

/**
 * Η απευθείας ανάθεση **ενός** είδους όπως τη βλέπει η οθόνη (GET `upkeep-declarations`) — μόνο ανοιχτή. Η μπάλα με τον
 * ΙΔΙΟ ολικό πίνακα του ιδιώτη (`ownerBallOf`), ώστε αίτημα προσφορών και απευθείας ανάθεση να μη διαφωνούν.
 *
 * §8.4 Φ3α — `record`: τα γεγονότα της ανάθεσης (προσφορά · ενημέρωση · παράδοση email · υπενθυμίσεις · απάντηση), όπως
 * ήδη στέλνει το `IssuanceBidView` του αιτήματος προσφορών· τα αποδίδουν τα ΙΔΙΑ συστατικά με την κάρτα του γραφείου.
 * `professional: null` = το έγγραφο «οι επαγγελματίες μου» δεν διαβάστηκε (το λέει η οθόνη, ποτέ μαντεμένο όνομα).
 */
export interface OwnerDirectIssuanceView {
  readonly documentKind: DocumentKind;
  readonly stage: IssuanceStage;
  readonly ballInCourt: OwnerBallParty | null;
  readonly record: IssuanceAssignmentRecord;
  readonly professional: OwnerDirectProfessionalView | null;
}

/**
 * - `none` — το ακίνητο δεν ζει σε προσωπικό βιβλίο (εταιρεία: η απευθείας ανάθεση είναι η §27 του μητρώου)·
 * - `unknown` — κάτι δεν διαβάστηκε τώρα (ποτέ «καμία ανάθεση» από άγνοια)·
 * - `known` — οι ανοιχτές απευθείας αναθέσεις (κενή λίστα = καμία).
 */
export type OwnerDirectIssuanceReading =
  | { readonly kind: 'none' }
  | { readonly kind: 'unknown' }
  | { readonly kind: 'known'; readonly items: readonly OwnerDirectIssuanceView[] };

/**
 * Κάθε άρνηση λέει στον άνθρωπο κάτι διαφορετικό — **κλειστό** σύνολο:
 * - `absent` · `retired` — το ακίνητο δεν είναι δικό του (≡ ανύπαρκτο) ή είναι αποσυρμένο (ADR-281)·
 * - `office-ledger` — ακίνητο σε βιβλίο **γραφείου**: εκεί ανατίθεται από το μητρώο (§27), όχι από εδώ·
 * - `unavailable` — κάτι που χρειάζεται η κρίση δεν διαβάστηκε τώρα·
 * - `secret-missing` — ο διακομιστής δεν μπορεί να υπογράψει σύνδεσμο ⇒ δεν στάλθηκε **τίποτα**·
 * - `stale` — το στάδιο άλλαξε από ό,τι είδε ο άνθρωπος·
 * - του μειωτή της ανάθεσης: `transition-refused` · `unqualified` · `actor-refused` · `terms-refused` · `receipt-mismatch`.
 */
export const OWNER_DIRECT_REFUSALS = [
  'absent', 'retired', 'office-ledger', 'unavailable', 'secret-missing', 'stale',
  'transition-refused', 'unqualified', 'actor-refused', 'terms-refused', 'receipt-mismatch',
] as const;
export type OwnerDirectRefusal = (typeof OWNER_DIRECT_REFUSALS)[number];

/** Άρνηση → (HTTP, κωδικός). Οι κωδικοί είναι και τα κλειδιά μηνυμάτων της οθόνης· ίδιες λέξεις με το αίτημα προσφορών. */
export const OWNER_DIRECT_ERROR_CODES: Readonly<Record<OwnerDirectRefusal, readonly [number, string]>> = {
  absent: [404, 'NOT_FOUND'],
  // Ο ίδιος κωδικός με τον φρουρό ακινήτου (`assertNotRetired`, ADR-281).
  retired: [409, 'ENTITY_RETIRED'],
  'office-ledger': [409, 'OFFICE_LEDGER'],
  unavailable: [503, 'ASSIGNMENTS_UNAVAILABLE'],
  // Ο ίδιος κωδικός με την αποστολή του γραφείου (§28).
  'secret-missing': [503, 'LINKS_UNAVAILABLE'],
  stale: [409, 'STALE'],
  'transition-refused': [409, 'TRANSITION_REFUSED'],
  unqualified: [422, 'UNQUALIFIED'],
  'actor-refused': [422, 'ACTOR_REFUSED'],
  'terms-refused': [409, 'TERMS_REFUSED'],
  'receipt-mismatch': [422, 'RECEIPT_MISMATCH'],
};

/** Ο κωδικός της απόκρισης → η άρνηση (η οθόνη διαλέγει μήνυμα) — από τον ΙΔΙΟ πίνακα, `null` = άγνωστος (βλάβη). */
export function ownerDirectRefusalOfCode(code: string | null): OwnerDirectRefusal | null {
  return OWNER_DIRECT_REFUSALS.find((refusal) => OWNER_DIRECT_ERROR_CODES[refusal][1] === code) ?? null;
}
