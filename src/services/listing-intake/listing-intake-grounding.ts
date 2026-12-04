/**
 * @fileoverview **Η επαλήθευση τεκμηρίου** (ADR-960 Φ2) — καμία υποψήφια χωρίς απόσπασμα που **υπάρχει** στα λόγια του
 * ανθρώπου. Καθαρό.
 * @related ADR-960 §4 Α2 · `./listing-intake-wire.ts` · `lib/owner-property/listing-intake-merge.ts` (ο κριτής τιμών)
 * @module services/listing-intake/listing-intake-grounding
 *
 * 🏆 **Πέρα από τους μεγάλους**: Facebook/eBay/Airbnb αφήνουν το μοντέλο να γεμίσει και ζητούν από τον άνθρωπο να
 * ελέγξει. Εδώ ισχύει η αρχή «source grounding» (Google LangExtract) **ως κανόνας κώδικα**: κάθε τιμή φέρει το απόσπασμα
 * από το οποίο βγήκε, και απόσπασμα που **δεν** βρίσκεται στο κείμενο σημαίνει τιμή που το μοντέλο επινόησε ⇒ πέφτει.
 *
 * 🔑 **Η βεβαιότητα υπολογίζεται, δεν δηλώνεται**: επαληθευμένο + `stated` ⇒ 0,9 · επαληθευμένο + `implied` ⇒ 0,6 ·
 * σύνθεση (τίτλος) ⇒ 0,5. Το απόσπασμα γίνεται το `evidence` που βλέπει ο άνθρωπος («…95 τ.μ.…»).
 *
 * ⛔ **ΚΑΝΕΝΑΣ ΔΕΥΤΕΡΟΣ ΚΡΙΤΗΣ ΤΙΜΩΝ**: εδώ κρίνεται μόνο η **προέλευση**. Αν η τιμή είναι αποδεκτή (θετικό εμβαδόν,
 * γνωστό είδος…) το αποφασίζει η πύλη γραφής μέσα στο `listingIntakeProposalOf`.
 */

import type { IntakeCandidate, IntakeSource, ListingIntakeField } from '@/lib/owner-property/listing-intake-proposal';

import { intakeCandidateOf, type IntakeBasis, type ListingIntakeAnswer } from './listing-intake-wire';

/** Η βεβαιότητα ανά βάση — ο **ένας** πίνακας. */
export const GROUNDED_CONFIDENCE = {
  stated: 0.9,
  implied: 0.6,
  composed: 0.5,
} as const satisfies Record<IntakeBasis | 'composed', number>;

/**
 * Πεδία που είναι **σύνθεση** και όχι απόσπασμα: ο τίτλος γράφεται από το μοντέλο (Ε5) — δεν υπάρχει αυτούσιος στο
 * κείμενο, άρα δεν απαιτεί απόσπασμα· παίρνει πάντα τη χαμηλότερη βεβαιότητα.
 */
const COMPOSED_FIELDS: ReadonlySet<ListingIntakeField> = new Set<ListingIntakeField>(['title']);

/** Κάτω από αυτό, ένα απόσπασμα («2», «ος») ταιριάζει σχεδόν σε κάθε κείμενο και δεν αποδεικνύει τίποτα. */
const MIN_QUOTE_CHARS = 3;

/**
 * Κείμενο για σύγκριση: χωρίς τόνους/διαλυτικά, πεζά, τελικό σίγμα = σίγμα, συμπτυγμένα κενά. Η φωνή και η πληκτρολόγηση
 * διαφέρουν ακριβώς σε αυτά, όχι σε λέξεις.
 */
export function groundingTextOf(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLocaleLowerCase('el')
    .replace(/ς/g, 'σ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Υπάρχει το απόσπασμα στο (ήδη κανονικοποιημένο) κείμενο; */
export function isQuoteGroundedIn(quote: string, groundedSource: string): boolean {
  const normalized = groundingTextOf(quote);
  return normalized.length >= MIN_QUOTE_CHARS && groundedSource.includes(normalized);
}

/** Η βεβαιότητα μιας απάντησης, ή `null` αν το απόσπασμά της δεν υπάρχει στο κείμενο. */
export function groundedConfidenceOf(answer: ListingIntakeAnswer, groundedSource: string): number | null {
  if (COMPOSED_FIELDS.has(answer.field)) return GROUNDED_CONFIDENCE.composed;
  if (answer.quote === null || !isQuoteGroundedIn(answer.quote, groundedSource)) return null;
  return GROUNDED_CONFIDENCE[answer.basis];
}

/** **Απαντήσεις → υποψήφιες**: μόνο ό,τι έχει τεκμήριο στο κείμενο και τη μορφή του πεδίου του. */
export function groundedIntakeCandidatesOf(
  answers: readonly ListingIntakeAnswer[],
  sourceText: string,
  source: IntakeSource,
): IntakeCandidate[] {
  const groundedSource = groundingTextOf(sourceText);
  const candidates: IntakeCandidate[] = [];
  for (const answer of answers) {
    const confidence = groundedConfidenceOf(answer, groundedSource);
    if (confidence === null) continue;
    const candidate = intakeCandidateOf(answer, { source, confidence, evidence: answer.quote });
    if (candidate !== null) candidates.push(candidate);
  }
  return candidates;
}
