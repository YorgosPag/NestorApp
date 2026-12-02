/**
 * @fileoverview ADR-945 §8.4 Φ3α — **οι λέξεις της απευθείας ανάθεσης του ιδιώτη** («Ανάθεση στον δικό μου
 *   επαγγελματία»): κουμπί · φόρμα · κάρτα κατάστασης · επιβεβαιώσεις · αρνήσεις.
 * @related OwnerDirectIssuanceCard.tsx · OwnerDirectAssignForm.tsx · hooks/document-registry/useOwnerDirectIssuance.ts ·
 *   components/owner-property/owner-issuance-labels.ts (στάδια + μπάλα στη φωνή του ιδιώτη — ΕΝΑ λεξιλόγιο)
 * @module components/document-registry/owner-direct-labels
 *
 * 🔑 Τα στάδια και η μπάλα **δεν** ξαναγράφονται: `OWNER_STAGE_KEYS` / `OWNER_BALL_KEYS` του αιτήματος προσφορών. Οι
 *    αρνήσεις παίρνουν τις **ίδιες** λέξεις με το αίτημα προσφορών (ίδιοι κωδικοί, `OWNER_DIRECT_ERROR_CODES`).
 * ⚠️ Κυριολεκτικά κλειδιά: ο γεννήτορας του route slice (CHECK 3.34) τα λύνει στατικά. Ολικοί χάρτες, κανένα `default`.
 * Data file — no logic.
 */

import type { OwnerDirectRefusal } from '@/lib/document-validity/issuance-owner-direct-request';
import { OWNER_ISSUANCE_ERROR_KEYS } from '@/components/owner-property/owner-issuance-labels';
import { SEND_ERROR_KEYS } from '@/components/document-registry/issuance-labels';

const K = 'document-registry:ownerDirect.';

export const OWNER_DIRECT_KEYS = {
  assign: `${K}assign`,
  assignHint: `${K}assignHint`,
  reassign: `${K}reassign`,
  dialogTitle: `${K}dialogTitle`,
  dialogDescription: `${K}dialogDescription`,
  nameLabel: `${K}nameLabel`,
  emailLabel: `${K}emailLabel`,
  emailHint: `${K}emailHint`,
  phoneLabel: `${K}phoneLabel`,
  noteLabel: `${K}noteLabel`,
  submit: `${K}submit`,
  cancel: `${K}cancel`,
  sending: `${K}sending`,
  sent: `${K}sent`,
  notDelivered: `${K}notDelivered`,
  heading: `${K}heading`,
  professional: `${K}professional`,
  professionalUnreadable: `${K}professionalUnreadable`,
  unknown: `${K}unknown`,
  approveQuote: `${K}approveQuote`,
  rejectQuote: `${K}rejectQuote`,
  cancelAssignment: `${K}cancelAssignment`,
  saving: `${K}saving`,
  approved: `${K}approved`,
  rejected: `${K}rejected`,
  decisionNotDelivered: `${K}decisionNotDelivered`,
  cancelled: `${K}cancelled`,
  cancelledNotDelivered: `${K}cancelledNotDelivered`,
} as const;

/** Οι τρεις επιβεβαιώσεις — αποδοχή · απόρριψη · ακύρωση (καμία πράξη που δεσμεύει χωρίς δεύτερο πάτημα). */
export const OWNER_DIRECT_CONFIRM_KEYS = {
  approveTitle: `${K}confirm.approveTitle`,
  approveDescription: `${K}confirm.approveDescription`,
  rejectTitle: `${K}confirm.rejectTitle`,
  rejectDescription: `${K}confirm.rejectDescription`,
  cancelTitle: `${K}confirm.cancelTitle`,
  cancelDescription: `${K}confirm.cancelDescription`,
  keep: `${K}confirm.keep`,
} as const;

/** Άρνηση του διακομιστή → μήνυμα· ίδιες λέξεις με το αίτημα προσφορών, και το «σύνδεσμοι μη διαθέσιμοι» της αποστολής §28. */
export const OWNER_DIRECT_ERROR_KEYS: Readonly<Record<OwnerDirectRefusal | 'failed', string>> = {
  failed: OWNER_ISSUANCE_ERROR_KEYS.failed,
  absent: OWNER_ISSUANCE_ERROR_KEYS.absent,
  retired: OWNER_ISSUANCE_ERROR_KEYS.retired,
  'office-ledger': OWNER_ISSUANCE_ERROR_KEYS['office-ledger'],
  unavailable: OWNER_ISSUANCE_ERROR_KEYS.unavailable,
  'secret-missing': SEND_ERROR_KEYS.LINKS_UNAVAILABLE,
  stale: OWNER_ISSUANCE_ERROR_KEYS.stale,
  'transition-refused': OWNER_ISSUANCE_ERROR_KEYS['transition-refused'],
  unqualified: OWNER_ISSUANCE_ERROR_KEYS.unqualified,
  'actor-refused': OWNER_ISSUANCE_ERROR_KEYS['actor-refused'],
  'terms-refused': OWNER_ISSUANCE_ERROR_KEYS['terms-refused'],
  'receipt-mismatch': OWNER_ISSUANCE_ERROR_KEYS['receipt-mismatch'],
};
