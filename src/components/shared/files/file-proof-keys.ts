/**
 * @fileoverview **Τι λέμε στον άνθρωπο για ένα αρχείο-απόδειξη** — ένα ζεύγος κλειδιών ανά είδος (ADR-900 §3.8.2 · ADR-963 §4.10)
 * @module components/shared/files/file-proof-keys
 *
 * 🔑 Η **μία** διατύπωση ανά είδος, για **δύο** επιφάνειες: το σήμα στη γραμμή του φακέλου (`FileProofBadge`) και την
 *    άρνηση του κάδου (`useFileListActions`). Ίδια αιτία ⇒ ίδια εξήγηση και ίδια διέξοδος, ποτέ δύο κείμενα που αποκλίνουν.
 * 🔑 `Record<VisibleProofKind, …>`: νέο είδος απόδειξης **δεν** μεταγλωττίζεται χωρίς διατύπωση.
 */

import type { VisibleProofKind } from '@/lib/files/file-hold';

export interface ProofInUseKeys {
  /** Η λέξη του σήματος — «Σε χρήση · …». */
  readonly label: string;
  /** Γιατί δεν διαγράφεται **και** τι κάνει ο άνθρωπος για να το αφαιρέσει. */
  readonly explain: string;
}

export const PROOF_IN_USE_KEYS: Readonly<Record<VisibleProofKind, ProofInUseKeys>> = {
  'ownership-verification': {
    label: 'list.proofInUse.ownershipVerification',
    explain: 'list.proofInUse.ownershipVerificationExplain',
  },
  'bank-attestation': {
    label: 'list.proofInUse.bankAttestation',
    explain: 'list.proofInUse.bankAttestationExplain',
  },
};
