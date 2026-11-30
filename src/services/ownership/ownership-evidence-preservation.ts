/**
 * @module services/ownership/ownership-evidence-preservation
 * @description **Το ΠΚΑ που κρίνεται ή αποδεικνύει, ΔΕΣΜΕΥΕΤΑΙ** (ADR-900 §3.8.2 · ADR-864 §21).
 *
 * Όσο μια επαλήθευση είναι `pending-review` ή `verified`, το αρχείο της στον φάκελο **δεν** σβήνεται: ο **ένας**
 * γραφέας διατήρησης (`file-preservation.service`) γράφει το `ovr_*` στο `preservedFor` του αρχείου, μέσα στη
 * **συναλλαγή** της μετάβασης. Κάθε τερματική μετάβαση (`withdrawn` · `rejected` · `revoked` · `superseded`) το βγάζει.
 * Σχήμα DMS (Nuxeo/Purview): έγγραφο που αναφέρεται από ενεργή διαδικασία δεν διαγράφεται· Odoo: ρητό σφάλμα με λόγο.
 *
 * 🔑 **Δύο φάσεις, όπως κάθε συναλλαγή Firestore**: πρώτα `readEvidenceFile` (αναγνώσεις), μετά `stageEvidenceMoves`
 * (εγγραφές), ομαδοποιημένες **ανά αρχείο** — η νέα απόδειξη και η `superseded` που αντικαθιστά μπορεί να δείχνουν στο
 * **ίδιο** ΠΚΑ, και δύο `tx.update` θα έσβηνε το ένα το άλλο.
 * 🔑 **Τα bytes ακολουθούν τη βάση**: μετά τη συναλλαγή, `reconcileEvidenceBytes` (GCS `temporaryHold`).
 *
 * 👁️ **Ορατή, όχι σιωπηλή**: το πρόθεμα `ovr` είναι δηλωμένο στο `lib/files/file-hold.ts` ως «ορατή χρήση» — ο
 * κάδος αρνείται `in-use-as-proof` και η γραμμή του φακέλου δείχνει σήμα. Ο άνθρωπος ξεκίνησε ο ίδιος τη διαδικασία.
 */

import 'server-only';

import type { DocumentData, DocumentReference, Firestore as AdminFirestore, Transaction } from 'firebase-admin/firestore';

import { COLLECTIONS } from '@/config/firestore-collections';
import { reconcilePreservedBytes, stagePreservationChange } from '@/services/file-record/file-preservation.service';
import type { OwnershipVerificationStatus } from '@/types/ownership-verification';

/** Οι καταστάσεις όπου το ΠΚΑ είναι **ζωντανή** απόδειξη — κάθε άλλη αφήνει το αρχείο ελεύθερο. */
const EVIDENCE_HOLDING_STATUSES: ReadonlySet<OwnershipVerificationStatus> = new Set(['pending-review', 'verified']);

/** Κρατά η κατάσταση αυτή το αρχείο δεσμευμένο; */
export function holdsEvidence(status: OwnershipVerificationStatus): boolean {
  return EVIDENCE_HOLDING_STATUSES.has(status);
}

/** Το έγγραφο του ΠΚΑ, διαβασμένο **μέσα** στη συναλλαγή. */
export interface EvidenceFile {
  readonly ref: DocumentReference;
  readonly data: DocumentData | undefined;
}

/** Ανάγνωση — πάντα **πριν** από κάθε εγγραφή της συναλλαγής. */
export async function readEvidenceFile(db: AdminFirestore, tx: Transaction, fileId: string): Promise<EvidenceFile> {
  const ref = db.collection(COLLECTIONS.FILES_PERSONAL).doc(fileId);
  return { ref, data: (await tx.get(ref)).data() };
}

/** Μία κίνηση: η επαλήθευση `verificationId` κρατά (`hold`) ή αφήνει το αρχείο `file`. */
export interface EvidenceMove {
  readonly file: EvidenceFile;
  readonly verificationId: string;
  readonly hold: boolean;
}

/** Η κίνηση που επιβάλλει η **νέα** κατάσταση μιας επαλήθευσης. */
export function evidenceMoveOf(file: EvidenceFile, verificationId: string, status: OwnershipVerificationStatus): EvidenceMove {
  return { file, verificationId, hold: holdsEvidence(status) };
}

interface FileMoves {
  readonly file: EvidenceFile;
  readonly place: string[];
  readonly release: string[];
}

/**
 * Εγγραφή — **μία** ανά αρχείο, όσες κινήσεις κι αν το αφορούν. Επιστρέφει τα έγγραφα που άγγιξε η πράξη, για τη
 * συμφιλίωση των bytes **μετά** τη συναλλαγή (και όταν τίποτα δεν άλλαξε: μισή αποτυχία διορθώνεται εκεί).
 */
export function stageEvidenceMoves(tx: Transaction, moves: ReadonlyArray<EvidenceMove | null>): DocumentReference[] {
  const byFile = new Map<string, FileMoves>();
  for (const move of moves) {
    if (move === null) continue;
    const entry = byFile.get(move.file.ref.path) ?? { file: move.file, place: [], release: [] };
    (move.hold ? entry.place : entry.release).push(move.verificationId);
    byFile.set(move.file.ref.path, entry);
  }
  for (const { file, place, release } of byFile.values()) {
    stagePreservationChange(tx, file.ref, file.data, { place, release });
  }
  return [...byFile.values()].map(({ file }) => file.ref);
}

/** Τα bytes ακολουθούν τη βάση — δεν πετά (το `reconcilePreservedBytes` γράφει log και συγκλίνει στην επόμενη). */
export async function reconcileEvidenceBytes(refs: ReadonlyArray<DocumentReference>): Promise<void> {
  await Promise.all(refs.map((ref) => reconcilePreservedBytes(ref)));
}
