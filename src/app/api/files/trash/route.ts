/**
 * @fileoverview **POST /api/files/trash** — κάδος και επαναφορά εταιρικών αρχείων ως πράξη διακομιστή.
 * @related ADR-845 §7.17 Α2 (κλάση Ο-35) · services/file-record/file-trash.service
 * @module app/api/files/trash/route
 *
 * Σώμα: `{ fileIds: string[], action: 'trash' | 'restore' }`
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔴 ΓΙΑΤΙ ΥΠΑΡΧΕΙ
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Ο κάδος γραφόταν από τον **browser**: φωτογραφία που πετάχτηκε έμενε στη δημόσια αγγελία, το
 * ίχνος μπορούσε να λείπει, και το δικαίωμα δημοσίευσης της διαβάθμισης παρακαμπτόταν με
 * βαρύτερη πράξη. Εδώ κρίση, γραφή, ίχνος και επαναπροβολή γίνονται **στο ίδιο αίτημα**.
 *
 * 🗂️ **Και τα δύο διαμερίσματα** (`withFileCustodyAuth`, ADR-866 §2.6.9 Β1): απουσία/`?custody=company` ⇒ ό,τι
 * ίσχυε (`withAuth`, `files`)· `?custody=personal` ⇒ `withPersonalOrOrgAuth`, `files_personal`, ο ίδιος σκελετός.
 * Ως το ADR-920 §14.11 Ζ3b ο προσωπικός κάδος γραφόταν από τον browser — και ένα αρχείο του **φακέλου ακινήτου**
 * που πεταγόταν έμενε στην αγγελία ιδιοκτήτη. Η γραμμή Δραστηριότητας μένει ατομικά ζευγαρωμένη, πλέον σε δέσμη
 * του διακομιστή (`writePersonalFileTrashState`).
 *
 * 🔑 **Η απάντηση φέρει τα αλλαγμένα αρχεία** (`files`): ο πελάτης εκπέμπει το `FILE_TRASHED` /
 * `FILE_RESTORED` **μετά** την επιβεβαίωση, με ό,τι έγραψε πραγματικά ο διακομιστής — ποτέ με
 * ό,τι *νόμιζε* ότι θα γραφτεί.
 *
 * 🔒 `SENSITIVE`: κατεβάζει ή ξαναβγάζει υλικό στο κοινό — ίδια βαθμίδα με τη διαβάθμιση. Ρητή
 * δήλωση εδώ, όχι `defineRoute` (CHECK 3.78).
 */

import 'server-only';

import { NextRequest, NextResponse } from 'next/server';

import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { withSensitiveRateLimit } from '@/lib/middleware/with-rate-limit';
import type {
  FileTrashChange,
  FileTrashProofInUse,
  FileTrashResponse,
} from '@/services/file-record/file-batch-act.types';
import {
  createLivePropertyProbe,
  isFileTrashAction,
  type FileTrashOutcome,
  writeFileTrashState,
  writePersonalFileTrashState,
} from '@/services/file-record/file-trash.service';
import {
  batchRefusal,
  readJsonBody,
  runFileBatch,
  runPersonalFileBatch,
  verdictOf,
  type ChangedBatchFile,
  type OwnedBatchFile,
} from '../_shared/file-batch-act';
import { withFileCustodyAuth, type FileCustodyCaller } from '../_shared/file-custody-route';

export const dynamic = 'force-dynamic';

/** Το πεδίο ως συμβολοσειρά, ή τίποτα — η βάση δεν εγγυάται σχήμα. */
function textOf(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/** Ό,τι χρειάζεται το γεγονός του πελάτη για ένα αρχείο που άλλαξε. */
function changeOf(file: OwnedBatchFile, purgeAt: string | null): FileTrashChange {
  return {
    fileId: file.fileId,
    purgeAt,
    displayName: textOf(file.data.displayName),
    entityId: textOf(file.data.entityId),
    entityType: textOf(file.data.entityType),
  };
}

type TrashExtra = Pick<FileTrashResponse, 'files' | 'proofsInUse'>;

/** Το `files` του σύρματος — ό,τι **άλλαξε**, κενό στην άρνηση ολόκληρου του αιτήματος. */
function filesOf(changed: readonly ChangedBatchFile<string | null>[]): Pick<FileTrashResponse, 'files'> {
  return { files: changed.map(({ file, detail }) => changeOf(file, detail)) };
}

/**
 * Η έκβαση του γραφέα → ετυμηγορία, **κρατώντας** το είδος απόδειξης μιας άρνησης `in-use-as-proof` (ADR-963 §4.10).
 * Ο κοινός σκελετός μεταφέρει μόνο τον κωδικό· το `metadata` το μαζεύει η πόρτα, ανά αίτημα, για το `proofsInUse`.
 */
function trashVerdict(outcome: FileTrashOutcome, fileId: string, proofs: FileTrashProofInUse[]) {
  if (outcome.kind === 'refused' && outcome.proofKind !== undefined) proofs.push({ fileId, proofKind: outcome.proofKind });
  return verdictOf(outcome, outcome.kind === 'changed' ? outcome.purgeAt : null);
}

/** Το `extra` ενός αιτήματος: τα αλλαγμένα **και** τα είδη των αρνημένων αποδείξεων (μαζεύτηκαν πριν κληθεί). */
function extraOf(proofs: readonly FileTrashProofInUse[]) {
  return (changed: readonly ChangedBatchFile<string | null>[]): TrashExtra => ({ ...filesOf(changed), proofsInUse: proofs });
}

async function handlePost(request: NextRequest, caller: FileCustodyCaller): Promise<NextResponse<FileTrashResponse>> {
  const payload = await readJsonBody(request);
  const { action } = payload;

  const proofs: FileTrashProofInUse[] = [];
  if (!isFileTrashAction(action)) return batchRefusal(400, 'action is invalid', extraOf(proofs)([]));

  if (caller.custody === 'personal') {
    return runPersonalFileBatch({
      payload,
      uid: caller.uid,
      action: `trash:${action}`,
      extra: extraOf(proofs),
      act: async (file) => trashVerdict(await writePersonalFileTrashState({ ...file, action, uid: caller.uid }), file.fileId, proofs),
    });
  }

  // Μία ανάγνωση ανά ακίνητο για όλη τη δέσμη — 30 φωτογραφίες του ίδιου ακινήτου, ένα ερώτημα.
  const propertyIsLive = createLivePropertyProbe(getAdminFirestore());

  return runFileBatch({
    payload,
    ctx: caller.ctx,
    action: `trash:${action}`,
    extra: extraOf(proofs),
    act: async (file, actor) => trashVerdict(await writeFileTrashState({ ...file, action, actor, propertyIsLive }), file.fileId, proofs),
  });
}

export const POST = withSensitiveRateLimit(withFileCustodyAuth(handlePost));
