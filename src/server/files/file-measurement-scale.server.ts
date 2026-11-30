/**
 * =============================================================================
 * Ο ΕΝΑΣ ΓΡΑΦΕΑΣ της κλίμακας μέτρησης ενός αρχείου — `FileRecord.measurementScale` (ADR-340 §3.13 · ADR-897 §3.12)
 * =============================================================================
 *
 * Ίδιο ιδίωμα με τους γραφείς γεγονότων εγγράφου: **καθαρή** απόφαση στον πυρήνα (`reduceMeasurementScale`), γραμμή
 * ιστορικού αρχείου **μετά** τη δέσμευση (`recordFileAudit` — το βιβλίο του κατόχου). Η **συναλλαγή** ανήκει στον
 * ενορχηστρωτή κλίμακας σχεδίου (`drawing-scale.server`, ADR-340 §3.13 Β), που γράφει εκεί ΚΑΙ τα υπόβαθρα που
 * ακολουθούν: εδώ ζουν μόνο η απόφαση (`decideMeasurementScaleWrite`) και το ιστορικό — ένας δρόμος, όχι δύο.
 *
 * 🔑 **CAS στο `revision`** μέσα στη συναλλαγή: δύο καρτέλες που βαθμονομούν ταυτόχρονα δεν σβήνουν η μία την άλλη·
 *    η δεύτερη παίρνει `conflict` μαζί με την τρέχουσα τιμή (Google AIP-154 etag).
 * 🔑 **Ο χώρος κρίνεται από το ΑΡΧΕΙΟ, όχι από το αίτημα**: PDF ⇒ μόνο `pdf-page`, εικόνα ⇒ μόνο `image`.
 * 🔑 **Οι σφραγίδες (ποιος · πότε) τις βάζει ο γραφέας** — ο πελάτης δεν μπορεί να δηλώσει άλλον βαθμονομητή.
 * 🔒 Ο πελάτης δεν γράφει ποτέ το πεδίο (`serverOwnedKeys()` στο `firestore.rules`).
 * 🔁 Ιδεμπότητα: την εγγυάται το σύνορο (`Idempotency-Key`, ADR-872)· και χωρίς αυτό, μια επανάληψη με το ίδιο
 *    `expectedRevision` βρίσκει πλέον άλλο `revision` ⇒ `conflict`, ποτέ διπλή εγγραφή.
 *
 * @module server/files/file-measurement-scale.server
 */

import 'server-only';

import type { Firestore as AdminFirestore } from 'firebase-admin/firestore';

import { COLLECTIONS } from '@/config/firestore-collections';
import { FieldValue } from '@/lib/firebaseAdmin';
import { FILE_COLLECTION, fileCustodyOf } from '@/lib/files/file-custody';
import {
  measurableKindOf,
  readFileMeasurementScale,
  reduceMeasurementScale,
  type FileMeasurementScale,
  type MeasurementScaleCommand,
  type MeasurementScaleReduction,
} from '@/lib/files/measurement-scale';
import { custodyOnly, type CustodyKind, type CustodyScope } from '@/lib/workspace/custody-scope';
import { recordFileAudit } from '@/services/file-audit-admin.service';
import type { FileAuditAction } from '@/types/file-audit';

/** Το όνομα του πεδίου — ΕΝΑ, για γραφέα, κανόνες και διαδοχή εκδόσεων. */
export const MEASUREMENT_SCALE_FIELD = 'measurementScale';

export interface WriteMeasurementScaleInput {
  /** Το διαμέρισμα που **ήδη** κρίθηκε από την αλυσίδα κατοχής (`loadOwnedFileRecord`). */
  readonly custody: CustodyKind;
  readonly fileId: string;
  readonly uid: string;
  readonly command: MeasurementScaleCommand;
}

export type WriteMeasurementScaleOutcome =
  | { readonly kind: 'written'; readonly measurementScale: FileMeasurementScale | null }
  | { readonly kind: 'conflict'; readonly measurementScale: FileMeasurementScale | null }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'not-measurable' }
  | { readonly kind: 'rejected'; readonly reason: 'space-mismatch' | 'nothing-to-confirm' };

export interface MeasurementScaleCommitted {
  readonly outcome: WriteMeasurementScaleOutcome;
  readonly owner: CustodyScope | null;
}

const AUDIT_ACTION: Readonly<Record<MeasurementScaleCommand['op'], FileAuditAction>> = {
  set: 'measurement_scale_set',
  confirm: 'measurement_scale_confirm',
  clear: 'measurement_scale_clear',
};

function outcomeOf(reduction: MeasurementScaleReduction): WriteMeasurementScaleOutcome {
  if (reduction.outcome === 'next') return { kind: 'written', measurementScale: reduction.next };
  if (reduction.outcome === 'conflict') return { kind: 'conflict', measurementScale: reduction.current };
  return { kind: 'rejected', reason: reduction.reason };
}

/** Το έγγραφο του αρχείου στο διαμέρισμα κατοχής του. */
export function fileRecordRef(db: AdminFirestore, custody: CustodyKind, fileId: string) {
  return db.collection(COLLECTIONS[FILE_COLLECTION[custody]]).doc(fileId);
}

/**
 * **Η απόφαση, χωρίς εγγραφή** — ό,τι διάβασε η συναλλαγή → αποτέλεσμα + η ενημέρωση που πρέπει να μπει (ή `null`).
 * Τη μοιράζονται ο γραφέας εδώ και ο ενορχηστρωτής κλίμακας σχεδίου (`drawing-scale.server`), που γράφει στην ΙΔΙΑ
 * συναλλαγή και τα εξαρτώμενα υπόβαθρα: όλες οι αναγνώσεις πρώτα, όλες οι εγγραφές μετά (κανόνας Firestore).
 */
export interface MeasurementScaleDecision extends MeasurementScaleCommitted {
  readonly update: Record<string, unknown> | null;
  /** Η κλίμακα μετά την πράξη — ίδια με την τρέχουσα όταν δεν γράφεται τίποτα. */
  readonly next: FileMeasurementScale | null;
}

export function decideMeasurementScaleWrite(
  data: FirebaseFirestore.DocumentData | undefined,
  input: WriteMeasurementScaleInput,
  at: string,
): MeasurementScaleDecision {
  if (data === undefined || data.isDeleted === true) return { outcome: { kind: 'not-found' }, owner: null, update: null, next: null };
  const kind = measurableKindOf({ ext: data.ext, contentType: data.contentType });
  if (kind === null) return { outcome: { kind: 'not-measurable' }, owner: null, update: null, next: null };
  const current = readFileMeasurementScale(data[MEASUREMENT_SCALE_FIELD]);
  const reduction = reduceMeasurementScale(current, input.command, kind, { by: input.uid, at });
  // 🔴 ΜΟΝΟ το πεδίο — κανένα `updatedAt`: η κλίμακα δεν είναι αλλαγή του εγγράφου, δεν ξαναπροβάλλει αγγελίες.
  const update = reduction.outcome === 'next' ? { [MEASUREMENT_SCALE_FIELD]: reduction.next ?? FieldValue.delete() } : null;
  const next = reduction.outcome === 'next' ? reduction.next : current;
  return { outcome: outcomeOf(reduction), owner: fileCustodyOf(data), update, next };
}

/** Η γραμμή ιστορικού ως επίπεδο πλαίσιο — αρκετό για να καταλάβει ο άνθρωπος **τι** δηλώθηκε. */
function auditMetadataOf(command: MeasurementScaleCommand): Record<string, string | number> {
  if (command.op !== 'set') return { page: command.page };
  const { evidence, metresPerSourceWidth } = command.scale;
  const detail = evidence.kind === 'two-point' ? `${evidence.distance} ${evidence.unit}`
    : evidence.kind === 'preset' ? `1:${evidence.ratio}`
      : evidence.kind === 'migrated' ? `background:${evidence.backgroundId}` : evidence.label;
  return { page: command.page, method: evidence.kind, detail, metresPerSourceWidth };
}

/** Η γραμμή ιστορικού **μετά** τη δέσμευση — μόνο για ό,τι γράφτηκε. `extra` = ό,τι πρόσθεσε ο καλών (π.χ. υπόβαθρα). */
export async function auditMeasurementScaleWrite(
  input: WriteMeasurementScaleInput,
  committed: MeasurementScaleCommitted,
  extra: Record<string, string | number> = {},
): Promise<void> {
  if (committed.outcome.kind !== 'written' || committed.owner === null) return;
  await recordFileAudit({
    fileId: input.fileId,
    action: AUDIT_ACTION[input.command.op],
    performedBy: input.uid,
    metadata: { ...auditMetadataOf(input.command), ...extra },
    ...custodyOnly(committed.owner),
  });
}
