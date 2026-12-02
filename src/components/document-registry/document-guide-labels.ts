/**
 * @fileoverview ADR-915 §47 — **οι λέξεις του οδηγού εγγράφου**: κοινά πεδία (εκδίδει · ισχύς · κόστος) και τα κείμενα
 *   ανά είδος (`GUIDED_DOCUMENT_KINDS`). Ολικοί χάρτες ⇒ νέο είδος με οδηγό δεν μεταγλωττίζεται χωρίς λέξεις.
 * @related config/document-validity/document-guides.ts (ποια είδη · ενέργειες · ισχύς) · RegistryDocumentGuide.tsx
 * @module components/document-registry/document-guide-labels
 *
 * ⚠️ Κυριολεκτικά κλειδιά (όχι template με μεταβλητή): ο γεννήτορας του route slice (CHECK 3.34) τα λύνει στατικά.
 * Data file — no logic.
 */

import type { GuidedDocumentKind } from '@/config/document-validity/document-guides';

const K = 'document-registry:guide.';

export const DOCUMENT_GUIDE_KEYS = {
  disclosure: `${K}disclosure`,
  validityHeading: `${K}validityHeading`,
  validityClass: `${K}validityClass`,
  validityYears: `${K}validityYears`,
  validityNote: `${K}validityNote`,
  costHeading: `${K}costHeading`,
  stepsHeading: `${K}stepsHeading`,
  actionsHeading: `${K}actionsHeading`,
  checkExistingHint: `${K}checkExistingHint`,
} as const;

/** §47.1 — «Έχετε ήδη επαγγελματία;»: οι τρεις μορφές του γνωστού επαγγελματία (`knownProfessionalStepOf`). */
export const KNOWN_PROFESSIONAL_KEYS = {
  assign: `${K}known.assign`,
  assignHint: `${K}known.assignHint`,
  afterConfirm: `${K}known.afterConfirm`,
  direct: `${K}known.direct`,
  /** ADR-945 §8.4 Φ3α — ιδιώτης πριν από την «Επιβεβαίωση»: η ανάθεση γίνεται από την κάρτα μετά. */
  directAfterConfirm: `${K}known.directAfterConfirm`,
} as const;

/** Τα κείμενα ενός είδους — τι είναι, βήματα με τη σειρά του πολίτη, κόστος, πότε χρειάζεται νέο πριν τη λήξη. */
export interface DocumentGuideText {
  readonly heading: string;
  readonly whatIs: string;
  readonly cost: string;
  readonly renewWhen: string;
  readonly checkExisting: string;
  readonly steps: readonly string[];
}

export const DOCUMENT_GUIDE_TEXT_KEYS: Readonly<Record<GuidedDocumentKind, DocumentGuideText>> = {
  'electrical-installation': {
    heading: `${K}electrical-installation.heading`,
    whatIs: `${K}electrical-installation.whatIs`,
    cost: `${K}electrical-installation.cost`,
    renewWhen: `${K}electrical-installation.renewWhen`,
    checkExisting: `${K}electrical-installation.checkExisting`,
    steps: [
      `${K}electrical-installation.steps.check`,
      `${K}electrical-installation.steps.hire`,
      `${K}electrical-installation.steps.sign`,
      `${K}electrical-installation.steps.track`,
    ],
  },
};
