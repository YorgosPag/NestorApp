/**
 * @fileoverview **Η άρνηση του κάδου αρχείων, τυποποιημένη** — καθαρό module, κανένα I/O (ADR-963 §4.10 · ADR-845 §7.17)
 * @module services/filesystem/file-trash-refusal
 * @related services/filesystem/file-trash.client (η μεταφορά) · services/file-record-lifecycle (ρίχνει) ·
 *          components/shared/files/hooks/useFileListActions (διαβάζει)
 *
 * 🔑 **Χωριστά από τη μεταφορά, επίτηδες**: το σφάλμα είναι **συμβόλαιο** ανάμεσα σε όποιον ρίχνει και όποιον διαβάζει·
 *    η μεταφορά (`requestFileTrash`) αντικαθίσταται σε tests και σε άλλους πελάτες — το σφάλμα δεν πρέπει να φεύγει μαζί της.
 */

import { DomainRefusal } from '@/lib/errors/domain-refusal';
import { isVisibleProofKind, type VisibleProofKind } from '@/lib/files/file-hold';
import type { FileTrashResponse } from '@/services/file-record/file-batch-act.types';

/**
 * **Η άρνηση του κάδου, τυποποιημένη** — ο καλών ρωτά `instanceof` και πεδία, ποτέ ταίριασμα κειμένου (`DomainRefusal`).
 *
 * 🔑 Πρότυπο `ErrorInfo` της Google (AIP-193): το `message` μένει το ίδιο (`"{κωδικός}: {fileId}: {λόγος}"`, για logs και
 * για όσους το διαβάζουν ήδη)· το **είδος απόδειξης** ταξιδεύει ως `metadata` (`proofKind`), ώστε ο άνθρωπος να δει τη
 * διέξοδο της **δικής του** διαδικασίας — ακόμη κι όταν η λίστα του ήταν μπαγιάτικη και δεν ήξερε ότι είναι απόδειξη.
 */
export class FileTrashRefusedError extends DomainRefusal {
  readonly httpStatus = 409 as const;

  constructor(
    readonly code: string,
    readonly firstError: string,
    /** Το είδος απόδειξης του **πρώτου** αρνημένου αρχείου, αν η άρνησή του ήταν `in-use-as-proof` — αλλιώς `null`. */
    readonly proofKind: VisibleProofKind | null,
  ) {
    super(`${code}: ${firstError}`);
    this.name = 'FileTrashRefusedError';
  }
}

/** Το είδος απόδειξης ενός αρχείου από την απάντηση — στενεμένο από το σύρμα, `null` αν λείπει ή είναι άγνωστο. */
export function proofKindOfRefusal(response: Pick<FileTrashResponse, 'proofsInUse'>, fileId: string): VisibleProofKind | null {
  // `?? []`: απάντηση χωρίς το πεδίο (παλιότερος διακομιστής) = κανένα είδος, ποτέ σφάλμα πάνω στην άρνηση.
  const kind = (response.proofsInUse ?? []).find((proof) => proof.fileId === fileId)?.proofKind;
  return isVisibleProofKind(kind) ? kind : null;
}
