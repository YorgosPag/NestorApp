/**
 * @fileoverview ADR-915 §27 · §42 — **το αίτημα** μιας πράξης ανάθεσης: το σχήμα του σώματος (σύνορο του route) και η
 *   ΜΙΑ μετάφραση αιτήματος → πράξης του μειωτή, κοινή για τον διακομιστή και την αισιόδοξη οθόνη.
 * @related issuance-assignment.ts (ο μειωτής) · services/document-registry/issuance-assignment.service.ts (ο κριτής) ·
 *   components/document-registry/registry-issuance.ts (η αισιόδοξη προβολή)
 * @module lib/document-validity/issuance-request
 *
 * 🔑 **Ο υπεύθυνος του αιτήματος είναι όποιον ΕΙΔΕ ο άνθρωπος** (`expectedOwnerContactId`). Ο διακομιστής τον
 *    ξανακρίνει **πριν** καλέσει τη μετάφραση (`lead-changed`)· άρα όταν φτάνει εδώ, είναι ο αληθινός.
 * 🔑 **Η αναθεώρηση της προσφοράς που ΕΙΔΕ** (`quoteRevision`, §42) ταξιδεύει με κάθε απόφαση: ο μειωτής αρνείται
 *    «ναι» σε τιμή που άλλαξε στο μεταξύ.
 *
 * **Layering**: leaf — zod + καθαρές συναρτήσεις, μηδέν I/O.
 */

import { z } from 'zod';

import { ISSUER_QUALIFICATIONS } from '@/config/document-validity/document-issuers';
import { DOCUMENT_KINDS } from '@/config/document-validity/document-validity';
import { isValidGreekVat } from '@/lib/validation/greek-vat-number';
import { GREEK_VAT_RATE_PERCENTS, type GreekVatRatePercent } from '@/subapps/accounting/services/config/vat-rates';
import { ONLINE_PAYMENT_METHODS } from '@/subapps/accounting/types/online-payment';

import {
  INSTRUCTION_CHANNELS,
  ISSUANCE_NOTE_MAX,
  ISSUANCE_STAGES,
  NOTICE_CHANNELS,
  REGISTRY_NUMBER_MAX,
  type IssuanceAction,
} from './issuance-assignment';
import { ADVANCE_POLICY, CANCELLATION_POLICIES } from './issuance-advance';
import { DELIVERY_CHANGE_POLICY } from './issuance-delivery-change';
import { INSPECTION_CONTACT_POLICY, INSPECTION_CONTACT_ROLES } from './issuance-inspection-contact';
import { OWNER_ATTESTATION_POLICY, OWNER_VERDICTS, type IssuanceOwnerAttestation } from './issuance-owner-attestation';
import {
  MYDATA_MARK_PATTERN,
  QUOTE_BASES,
  QUOTE_DELIVERY_BUSINESS_DAYS,
  QUOTE_SCOPE_ITEMS,
  type QuoteTerms,
} from './issuance-quote';

const target = {
  propertyId: z.string().trim().min(1),
  documentKind: z.enum(DOCUMENT_KINDS),
  /** Το στάδιο που **είδε** ο άνθρωπος — `null` = καμία ενεργή ανάθεση (CAS). */
  expectedStage: z.enum(ISSUANCE_STAGES).nullable(),
};

/** Κείμενο προαιρετικό: κενό ⇒ `null` (ένα άδειο πεδίο φόρμας δεν είναι σημείωση). */
/** Προαιρετικό κείμενο ανθρώπου: trim · όριο · κενό ⇒ `null`. ADR-945 §8.4 Φ2β — το ίδιο και στο σύρμα του ιδιώτη. */
export const optionalText = (max: number) => z.string().trim().max(max).nullable().transform((value) => (value === '' ? null : value));

/** Κείμενο υποχρεωτικό (αιτιολογία): κενό ⇒ άρνηση στο σύνορο, όχι στον μειωτή. */
export const requiredText = (max: number) => z.string().trim().min(1).max(max);

/** ISO ημέρα `YYYY-MM-DD` — κοινή με το σχήμα του δίσκου. */
export const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** Συντελεστής ΦΠΑ **του πίνακα** (`24 | 13 | 6 | 0`) — κοινός με το σχήμα του δίσκου. */
export const vatRatePercentSchema = z.number().refine(
  (rate): rate is GreekVatRatePercent => (GREEK_VAT_RATE_PERCENTS as readonly number[]).includes(rate),
);
/** §42 — η αναθεώρηση της προσφοράς που είδε όποιος αποφασίζει (κοινή με την απευθείας ανάθεση του ιδιώτη). */
export const quoteRevisionSchema = z.number().int().min(1);
/** §45 Φ2 — «παράδοση σε N εργάσιμες από την έγκριση» — κοινό με το σχήμα του δίσκου. */
export const deliveryBusinessDaysSchema = z.number().int().min(QUOTE_DELIVERY_BUSINESS_DAYS.min).max(QUOTE_DELIVERY_BUSINESS_DAYS.max);
const positiveMinor = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);

/** ADR-943 — η προκαταβολή των όρων· κοινό με το σχήμα του δίσκου. Φ4 — `inspectionValueMinor`: η αξία της αυτοψίας, βάση του αναλογικού τιμήματος (ν.2251/1994 3ι §3). */
export const advanceTermsSchema = z.object({ amountMinor: positiveMinor, policy: z.enum(CANCELLATION_POLICIES), inspectionValueMinor: positiveMinor });

/**
 * §42 — οι όροι της προσφοράς (χωρίς τη σημείωση, που ταξιδεύει δίπλα τους). Το σχήμα κρίνει **μορφή**· το «ισχύει
 * από σήμερα» και το «επιτρέπεται αναθεώρηση» τα κρίνει ο μειωτής, με το ρολόι του διακομιστή.
 */
export const quoteTermsBody = z.object({
  basis: z.enum(QUOTE_BASES),
  amountMinor: positiveMinor,
  vatRatePercent: vatRatePercentSchema,
  vatIncluded: z.boolean(),
  validUntil: isoDay,
  scope: z.array(z.enum(QUOTE_SCOPE_ITEMS)).min(1).max(QUOTE_SCOPE_ITEMS.length).transform((items) => [...new Set(items)]),
  /** §45 Φ2 — υποχρεωτικό σε κάθε νέα προσφορά: πρόσωπο + τιμή + **χρόνος** εγκρίνονται μαζί. */
  deliveryBusinessDays: deliveryBusinessDaysSchema,
  /** ADR-943 Κ-3 — προκαταβολή + πολιτική + αξία αυτοψίας· `null` = καμία. Το «ως 50% του συνόλου» το κρίνει ο μειωτής. */
  advance: advanceTermsSchema.nullable().default(null),
});

export type QuoteTermsBody = z.infer<typeof quoteTermsBody>;

/**
 * Τα πεδία ενός παραστατικού (ΜΑΡΚ myDATA · ημέρα έκδοσης · σύνολο σε λεπτά) — **ένα** σχήμα για το τελικό (§42) και για
 * την προκαταβολή (ADR-943 Κ-7), από γραφείο και από μηχανικό.
 */
export const receiptFields = {
  mark: z.string().trim().regex(MYDATA_MARK_PATTERN),
  issuedOn: isoDay,
  totalMinor: positiveMinor,
};

/** ADR-943 Φ5δ — ο μηχανικός καταγράφει τον ΜΑΡΚ της προκαταβολής από τον χώρο της συμμετοχής του (CAS όπως το γραφείο). */
export const issuanceAdvanceReceiptBody = z.object({ expectedStage: z.enum(ISSUANCE_STAGES).nullable(), ...receiptFields });

export type IssuanceAdvanceReceiptBody = z.infer<typeof issuanceAdvanceReceiptBody>;

/** Οι όροι + η σημείωση → οι όροι του μειωτή. */
export function quoteTermsOf(terms: QuoteTermsBody, note: string | null): QuoteTerms {
  return { ...terms, note };
}

export const issuanceAssignmentBody = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('propose'),
    ...target,
    professionalContactId: z.string().trim().min(1),
    qualification: z.enum(ISSUER_QUALIFICATIONS),
    registryNumber: optionalText(REGISTRY_NUMBER_MAX),
  }),
  z.object({
    action: z.literal('decide'),
    ...target,
    outcome: z.enum(['approved', 'rejected']),
    channel: z.enum(INSTRUCTION_CHANNELS),
    note: optionalText(ISSUANCE_NOTE_MAX),
    expectedOwnerContactId: z.string().trim().min(1),
    /** §42 — η αναθεώρηση της προσφοράς που **είδε** ο άνθρωπος. */
    quoteRevision: quoteRevisionSchema,
  }),
  z.object({ action: z.literal('notify'), ...target, channel: z.enum(NOTICE_CHANNELS) }),
  z.object({ action: z.literal('respond'), ...target, outcome: z.enum(['accepted', 'declined']) }),
  /** §42 — προσφορά που έφτασε στο γραφείο εκτός συνδέσμου (τηλέφωνο · email) και **καταγράφεται**. */
  z.object({ action: z.literal('record-quote'), ...target, terms: quoteTermsBody, note: optionalText(ISSUANCE_NOTE_MAX) }),
  /** §42 — το παραστατικό της εγκεκριμένης τιμής: ΜΑΡΚ myDATA · ημέρα έκδοσης · σύνολο σε λεπτά. */
  z.object({ action: z.literal('record-receipt'), ...target, ...receiptFields }),
  /**
   * §45 Φ2 — ορισμός (χωρίς δέσμευση στην προσφορά) ή **αλλαγή** της προθεσμίας παράδοσης. Η αιτιολογία είναι
   * υποχρεωτική στην αλλαγή — την κρίνει ο μειωτής, που ξέρει αν υπάρχει ήδη προθεσμία.
   */
  z.object({ action: z.literal('schedule-delivery'), ...target, dueOn: isoDay, reason: optionalText(ISSUANCE_NOTE_MAX) }),
  /**
   * §45.15 — ο υπεύθυνος επικοινωνίας αυτοψίας: **επαφή του γραφείου** + ιδιότητα. Το «Άλλο» θέλει κείμενο — το κρίνει
   * ο μειωτής, που ξέρει και αν είναι ίδιος με τον τρέχοντα.
   */
  z.object({
    action: z.literal('set-inspection-contact'),
    ...target,
    contactId: z.string().trim().min(1),
    role: z.enum(INSPECTION_CONTACT_ROLES),
    roleOther: optionalText(INSPECTION_CONTACT_POLICY.roleOtherMax),
  }),
  /** §45.20 Φ6γ — το γραφείο **απορρίπτει** το αίτημα νέας ημερομηνίας του μηχανικού, με αιτιολογία (η αποδοχή = `schedule-delivery`). */
  z.object({ action: z.literal('decline-delivery-change'), ...target, reason: requiredText(DELIVERY_CHANGE_POLICY.reasonMax) }),
  /**
   * ADR-943 Φ5γ (Θ-5) — η απόφαση του γραφείου στη διαφορά της προκαταβολής: πόσα **συνολικά** στον μηχανικό, με αιτιολογία.
   * Όριο ποσού και «μόνο σε διαφορά» τα κρίνει ο μειωτής, που ξέρει τι εισπράχθηκε.
   */
  z.object({
    action: z.literal('resolve-advance-dispute'),
    ...target,
    releaseMinor: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    reason: requiredText(ADVANCE_POLICY.resolutionReasonMax),
  }),
  /**
   * ADR-943 Φ5δ (Κ-7) — το παραστατικό της **προκαταβολής**: ΜΑΡΚ · ημέρα έκδοσης · ποσό. Το ποσό = ό,τι εισπράχθηκε — το
   * κρίνει ο μειωτής, που ξέρει τα γεγονότα (`receipt-mismatch` αλλιώς).
   */
  z.object({ action: z.literal('record-advance-receipt'), ...target, ...receiptFields }),
  /**
   * ADR-943 Φ5δ (Ζ-3) — αντίρρηση στην αυτοψία **για λογαριασμό του ιδιοκτήτη** (π.χ. τηλεφώνησε στο γραφείο). Παράθυρο
   * και μοναδικότητα τα κρίνει ο μειωτής (`canObjectToStart`).
   */
  z.object({ action: z.literal('object-start'), ...target, reason: requiredText(ADVANCE_POLICY.objectionReasonMax) }),
  z.object({ action: z.literal('cancel'), ...target }),
]);

export type IssuanceAssignmentBody = z.infer<typeof issuanceAssignmentBody>;

// ---------------------------------------------------------------------------
// §28 — αποστολή με σύνδεσμο (γραφείο) · απάντηση από σύνδεσμο (χωρίς λογαριασμό)
// ---------------------------------------------------------------------------

/** Σε ποιον πάει το μήνυμα: ο **υπεύθυνος** ιδιοκτήτης (έγκριση) ή ο επαγγελματίας (αίτημα προσφοράς). */
export const ISSUANCE_AUDIENCES = ['owner', 'professional'] as const;
export type IssuanceAudience = (typeof ISSUANCE_AUDIENCES)[number];

/**
 * Το πρόχειρο — ό,τι διαλέγει ο άνθρωπος πριν πατήσει «Αποστολή». Η προεπισκόπηση και η αποστολή διαβάζουν το **ίδιο**
 * σώμα, άρα ό,τι είδε είναι ό,τι φεύγει. `informContactIds`: οι συνιδιοκτήτες που θα ενημερωθούν (μόνο για `owner`).
 */
export const issuanceSendBody = z.object({
  ...target,
  audience: z.enum(ISSUANCE_AUDIENCES),
  note: optionalText(ISSUANCE_NOTE_MAX),
  /** Μόνο για `owner`: ο υπεύθυνος που **είδε** ο άνθρωπος (ίδια CAS με την απόφαση). */
  expectedOwnerContactId: z.string().trim().min(1).nullable(),
  informContactIds: z.array(z.string().trim().min(1)).max(20),
  /**
   * §29 — ο σύνδεσμος ζητά **και** κωδικό που λέει το γραφείο τηλεφωνικά (DocuSign «Access Code»). Λείπει ⇒ `true`:
   * η ασφαλής επιλογή είναι η προεπιλογή, και ένας παλιός πελάτης δεν στέλνει «σιωπηλά» σύνδεσμο χωρίς κωδικό.
   */
  requireAccessCode: z.boolean().default(true),
  /**
   * §31 — αυτόματες υπενθυμίσεις αν δεν απαντήσει (72 ώρες μετά · την παραμονή της λήξης). Προεπιλογή ενεργές, όπως στο
   * DocuSign και το Adobe Sign· ξεκινούν **μόνο** αν το μήνυμα του γραφείου έφυγε — ποτέ αυτόματη πρώτη αποστολή.
   */
  sendReminders: z.boolean().default(true),
});

export type IssuanceSendBody = z.infer<typeof issuanceSendBody>;

/**
 * Οι απαντήσεις της σελίδας-συνδέσμου — το ακροατήριο κρίνεται από το **έγγραφο**, όχι από το αίτημα. `accept` μένει
 * **μόνο** για παλιές αναθέσεις (§27)· στη ροή §42 ο επαγγελματίας απαντά `quote` ή `decline`.
 */
export const ISSUANCE_LINK_ANSWERS = ['approve', 'reject', 'accept', 'decline', 'quote'] as const;
export type IssuanceLinkAnswer = (typeof ISSUANCE_LINK_ANSWERS)[number];

/** Ό,τι πληκτρολόγησε ο άνθρωπος — η κανονικοποίηση (μόνο ψηφία) και η κρίση γίνονται στον διακομιστή. */
const typedAccessCode = z.string().max(32);

const linkAnswerCommon = {
  note: optionalText(ISSUANCE_NOTE_MAX),
  /** §29 — ο κωδικός, **ξανά** με την απάντηση: η πόρτα δεν κρατά «ξεκλείδωτη» συνεδρία, κρίνει κάθε πράξη. */
  accessCode: typedAccessCode.nullable().default(null),
};

/**
 * §45.15 — η κρίση του ιδιοκτήτη για κάθε ιδιοκτήτη: «σωστό» ή «διόρθωση» με νέο ΑΦΜ (ψηφίο ελέγχου **ήδη** στο
 * σύνορο). Το «ίδιο σύνολο» το κρίνει ο διακομιστής (`ownerAttestationOf`), με τους ιδιοκτήτες του μητρώου.
 */
export const ownerAttestationBody = z.object({
  owners: z.array(z.object({
    contactId: z.string().trim().min(1),
    verdict: z.enum(OWNER_VERDICTS),
    vatNumber: z.string().trim().max(32).nullable().default(null),
  }).refine((owner) => owner.verdict === 'confirmed' || (owner.vatNumber !== null && isValidGreekVat(owner.vatNumber))))
    .max(OWNER_ATTESTATION_POLICY.maxOwners),
  missingNote: optionalText(OWNER_ATTESTATION_POLICY.missingNoteMax).default(null),
});

export const issuanceLinkAnswerBody = z.discriminatedUnion('answer', [
  /**
   * §42 — ο υπεύθυνος κρίνει **την αναθεώρηση που είδε**. §45.15 — μαζί, ό,τι βεβαιώνει για τους ιδιοκτήτες· `null` =
   * η σελίδα δεν έδειξε ιδιοκτήτες (δεν διαβάστηκαν · παλιά σελίδα).
   */
  z.object({ answer: z.literal('approve'), ...linkAnswerCommon, quoteRevision: quoteRevisionSchema, ownerAttestation: ownerAttestationBody.nullable().default(null) }),
  z.object({ answer: z.literal('reject'), ...linkAnswerCommon, quoteRevision: quoteRevisionSchema }),
  z.object({ answer: z.literal('accept'), ...linkAnswerCommon }),
  z.object({ answer: z.literal('decline'), ...linkAnswerCommon }),
  z.object({ answer: z.literal('quote'), ...linkAnswerCommon, terms: quoteTermsBody }),
]);

export type IssuanceLinkAnswerBody = z.infer<typeof issuanceLinkAnswerBody>;

/** §29 — «ξεκλείδωσε την όψη»: μία προσπάθεια κωδικού, που μετρά στο όριο όπως και η απάντηση. */
export const issuanceLinkUnlockBody = z.object({ accessCode: typedAccessCode });

export type IssuanceLinkUnlockBody = z.infer<typeof issuanceLinkUnlockBody>;

/**
 * ADR-943 §5.9 — η έναρξη πληρωμής προκαταβολής: τρόπος, γλώσσα, και το **ρητό αίτημα έναρξης** ως δύο `true` (Κ-6 ·
 * ν.2251/1994 3ι §4 α ii · 3ιβ (α)) — `false` ή απουσία ⇒ το σώμα απορρίπτεται, η πληρωμή δεν ξεκινά. **Ποτέ** ποσό.
 */
export const issuanceAdvanceCheckoutBody = z.object({
  method: z.enum(ONLINE_PAYMENT_METHODS),
  locale: z.enum(['el', 'en']),
  startRequested: z.literal(true),
  acknowledgesWithdrawalLoss: z.literal(true),
  accessCode: typedAccessCode.nullable().default(null),
}).strict();

/**
 * ADR-943 Φ5β (Ζ-3) — το σώμα του `POST /api/issuance-link/advance-objection`: η αιτιολογία της αντίρρησης του ιδιοκτήτη
 * (κείμενο ανθρώπου, όριο του τομέα) και ο κωδικός §29. Ο μειωτής ξανακρίνει παράθυρο και μήκος.
 */
export const issuanceAdvanceObjectionBody = z.object({
  reason: z.string().trim().min(1).max(ADVANCE_POLICY.objectionReasonMax),
  accessCode: typedAccessCode.nullable().default(null),
}).strict();
export type IssuanceAdvanceObjectionBody = z.infer<typeof issuanceAdvanceObjectionBody>;

/** Ποιο ακροατήριο δίνει κάθε απάντηση — ιδιοκτήτης εγκρίνει/αρνείται, επαγγελματίας προσφέρει/αρνείται. */
export const LINK_ANSWER_AUDIENCE: Readonly<Record<IssuanceLinkAnswer, IssuanceAudience>> = {
  approve: 'owner',
  reject: 'owner',
  accept: 'professional',
  decline: 'professional',
  quote: 'professional',
};

/**
 * Η απάντηση του συνδέσμου → η πράξη του **ίδιου** μειωτή. Ο υπεύθυνος είναι αυτός **στον οποίο στάλθηκε** το αίτημα
 * (ο μειωτής το ξανακρίνει)· `channel: null` = αποφασίζει ο ίδιος, όχι καταγραφή. `ownerAttestation` = το τεκμήριο
 * **ήδη κριμένο** από τον διακομιστή (§45.15) — ποτέ το ωμό σώμα του πελάτη.
 * ADR-945 §8 Δ4β — `ownerContactId: null` = σύνδεσμος **χωρίς** υπεύθυνο-επαφή (βιβλίο ιδιώτη: αποφασίζει ο ίδιος, Δ3) ⇒
 * απόφαση από τον σύνδεσμο **δεν** υπάρχει (`null`), ποτέ απόφαση με εφευρεμένο υπεύθυνο.
 */
export function linkAnswerActionOf(answer: IssuanceLinkAnswerBody, ownerContactId: string | null, ownerAttestation: IssuanceOwnerAttestation | null): IssuanceAction | null {
  switch (answer.answer) {
    case 'approve':
    case 'reject': return ownerContactId === null ? null : {
      kind: 'decide',
      outcome: answer.answer === 'approve' ? 'approved' : 'rejected',
      channel: null,
      note: answer.note,
      ownerContactId,
      quoteRevision: answer.quoteRevision,
      ownerAttestation: answer.answer === 'approve' ? ownerAttestation : null,
    };
    case 'accept': return { kind: 'respond', outcome: 'accepted', note: answer.note };
    case 'decline': return { kind: 'respond', outcome: 'declined', note: answer.note };
    case 'quote': return { kind: 'quote', terms: quoteTermsOf(answer.terms, answer.note) };
  }
}

/** Το αίτημα → η πράξη του μειωτή. */
export function issuanceActionOf(request: IssuanceAssignmentBody): IssuanceAction {
  switch (request.action) {
    case 'propose': return {
      kind: 'propose',
      // Το γραφείο διαλέγει **επαφή** του βιβλίου του (ADR-945 Δ4: η ένωση, ποτέ σκέτο id).
      professional: { kind: 'contact', contactId: request.professionalContactId },
      credential: { qualification: request.qualification, registryNumber: request.registryNumber },
    };
    case 'decide': return {
      kind: 'decide',
      outcome: request.outcome,
      channel: request.channel,
      note: request.note,
      ownerContactId: request.expectedOwnerContactId,
      quoteRevision: request.quoteRevision,
      // Καταγραφή του γραφείου: κανένα τεκμήριο ιδιοκτητών — το βεβαιώνει μόνο ο ίδιος ο ιδιοκτήτης (§45.15).
      ownerAttestation: null,
    };
    // Καταγραφή του γραφείου: χωρίς μήνυμα της εφαρμογής (το μήνυμα με σύνδεσμο το γράφει η αποστολή, §28).
    case 'notify': return { kind: 'notify', channel: request.channel, invitationId: null, note: null, verification: null };
    case 'respond': return { kind: 'respond', outcome: request.outcome, note: null };
    case 'record-quote': return { kind: 'quote', terms: quoteTermsOf(request.terms, request.note) };
    case 'record-receipt': return { kind: 'record-receipt', mark: request.mark, issuedOn: request.issuedOn, totalMinor: request.totalMinor };
    case 'schedule-delivery': return { kind: 'schedule-delivery', dueOn: request.dueOn, reason: request.reason };
    case 'set-inspection-contact': return { kind: 'set-inspection-contact', contactId: request.contactId, role: request.role, roleOther: request.roleOther };
    case 'decline-delivery-change': return { kind: 'decline-delivery-change', reason: request.reason };
    case 'resolve-advance-dispute': return { kind: 'resolve-advance-dispute', releaseMinor: request.releaseMinor, reason: request.reason };
    case 'record-advance-receipt': return { kind: 'record-advance-receipt', mark: request.mark, issuedOn: request.issuedOn, totalMinor: request.totalMinor };
    case 'object-start': return { kind: 'object-start', reason: request.reason };
    // Η ακύρωση του γραφείου είναι πάντα «ακυρώθηκε»· το «δεν επιλέχθηκε» το γράφει μόνο η ανάθεση αιτήματος (ADR-945 §7.2).
    case 'cancel': return { kind: 'cancel', reason: 'cancelled' };
  }
}
