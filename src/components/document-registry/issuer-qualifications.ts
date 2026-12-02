/**
 * @fileoverview ADR-915 §18 · §47.1 · ADR-945 §8.4 Φ3α — **τα προσόντα που επιτρέπει ο νόμος για τον εκδότη ενός
 *   εγγράφου**: η λίστα (επιλογές της φόρμας), το μοναδικό (προεπιλογή) και η φράση «Α ή Β» (η ΙΔΙΑ λέξη με το «Εκδίδει»).
 * @related config/document-validity/document-validity.ts (`documentKindSpec(…).issuer`) · IssuanceCredentialFields.tsx ·
 *   RegistryDocumentGuide.tsx · OwnerDirectIssuanceSlot.tsx
 * @module components/document-registry/issuer-qualifications
 *
 * 🔑 Ένα σημείο: η φόρμα του γραφείου, η φόρμα του ιδιώτη, ο οδηγός και η κάρτα ρωτούν **εδώ** — καμία δεύτερη ανάγνωση
 *    του καταλόγου εκδοτών. Κανένα I/O, κανένα συστατικό: φθηνό για το πρώτο καρέ (CHECK 3.34).
 */

import type { IssuerQualification } from '@/config/document-validity/document-issuers';
import { documentKindSpec, type DocumentKind } from '@/config/document-validity/document-validity';
import { formatList } from '@/lib/intl-formatting';
import { qualificationText, type LabelTranslate } from '@/components/document-registry/document-registry-labels';

/** Τα προσόντα που επιτρέπει ο νόμος για τον εκδότη αυτού του είδους — κενό αν δεν το εκδίδει επαγγελματίας. */
export function qualificationsOf(kind: DocumentKind): readonly IssuerQualification[] {
  const { issuer } = documentKindSpec(kind);
  return issuer.kind === 'professional' ? issuer.qualifications : [];
}

/** Ένα μόνο νόμιμο προσόν ⇒ ήδη επιλεγμένο (καμία άσκοπη επιλογή). */
export function onlyQualificationOf(kind: DocumentKind): IssuerQualification | null {
  const options = qualificationsOf(kind);
  return options.length === 1 ? options[0] : null;
}

/** Τα προσόντα που υπογράφουν (any-of) ως φράση — `null` όταν εκδίδει αρχή. ΜΙΑ φράση για «Εκδίδει» **και** §47.1. */
export function qualificationPhraseOf(t: LabelTranslate, kind: DocumentKind): string | null {
  const options = qualificationsOf(kind);
  return options.length === 0 ? null : formatList(options.map((q) => qualificationText(t, q)), 'disjunction');
}
