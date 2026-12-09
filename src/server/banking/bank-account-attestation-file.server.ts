import 'server-only';

/**
 * @fileoverview Τα **bytes** της βεβαίωσης τράπεζας — κρίση · αποθήκευση μία φορά · κλείδωμα · εγγραφή `ready` (ADR-963 §4.10)
 * @description Ό,τι αφορά το **αρχείο** της βεβαίωσης, χωρίς λογαριασμό: ο ορχηστρωτής
 *   (`bank-account-attestation.server`) το δένει στον λογαριασμό μέσα στη συναλλαγή του ΕΝΑ γραφέα ταυτότητας.
 *
 *   Η σειρά είναι το συμβόλαιο (ίδια αρχή με το `file-preservation.service`: «τα bytes πρώτα»):
 *   1. **κρίση στα bytes** (`content-signature`): PDF/PNG/JPEG, ≤ `FILE_TYPE_CONFIG['bank-attestation'].maxSize`·
 *      η δήλωση του browser (όνομα · MIME) **δεν** μετρά.
 *   2. **αποθήκευση μία φορά** (`createObjectOnce`, `ifGenerationMatch: 0`, crc32c) σε κλειδί που κουβαλά **μόνο** ids
 *      (`buildStoragePath`) — ποτέ IBAN· και ουδέτερο αρχικό όνομα (το όνομα του ανθρώπου μπορεί να κρατά IBAN).
 *   3. **κλείδωμα** (`preserveObjectBytes`, GCS `temporaryHold`) **πριν** γραφτεί η βάση.
 *   4. η εγγραφή γεννιέται `ready` **με** τη διατήρηση (`preservationFieldsAtBirth`) στη συναλλαγή του καλούντα.
 *   Άρνηση της συναλλαγής ⇒ {@link discardAttestationBytes}: ξεκλείδωμα + διαγραφή, κανένα ίχνος στον κάδο.
 *
 *   Η εγγραφή αρχείου είναι κανονικό `FileRecord` (CHECK 3.87: καμία σημαία έγκρισης, κανένα πεδίο CDE με το χέρι).
 *
 * @module server/banking/bank-account-attestation-file
 * @see ADR-963 §4.10 · ADR-895 §6 (Ε1: ΕΕ) · ADR-916 Φ-Δ.7α (διατήρηση)
 */

import type { DocumentReference, Firestore, Transaction } from 'firebase-admin/firestore';

import { BANK_ATTESTATION_PURPOSE, BANK_ATTESTATION_SIGNATURES, bankAttestationProofId } from '@/config/banking/bank-account-verification';
import { ENTITY_TYPES, FILE_CATEGORIES, FILE_DOMAINS } from '@/config/domain-constants';
import { FILE_LIFECYCLE_STATES } from '@/config/file-lifecycle-states';
import { FILE_TYPE_CONFIG } from '@/config/file-upload-config';
import { COLLECTIONS } from '@/config/firestore-collections';
import { CONTENT_SIGNATURE_HEAD_BYTES, sniffContent, type ContentSignature } from '@/lib/files/content-signature';
import { placementForNewFile } from '@/lib/files/new-file-placement';
import { getErrorMessage } from '@/lib/error-utils';
import { sha256Hex } from '@/lib/hash/sha256';
import { createModuleLogger } from '@/lib/telemetry';
import { fileStorageBucket } from '@/server/files/file-record-bucket';
import { createObjectOnce } from '@/server/storage/create-object-once.server';
import { recordFileAudit } from '@/services/file-audit-admin.service';
import { buildPendingFileRecordData } from '@/services/file-record';
import { archiveUpdates } from '@/services/file-record/file-archive.service';
import { setTemporaryHold } from '@/services/file-record/file-hold.service';
import { purgeFileRecord } from '@/services/file-record/file-purge-helpers';
import {
  preservationFieldsAtBirth, preserveObjectBytes, reconcilePreservedBytes, stagePreservationRelease,
} from '@/services/file-record/file-preservation.service';
import { readyFileRecordData } from '@/services/file-record/ready-file-record.server';
import { generateFileId } from '@/services/enterprise-id.service';
import { SERVER_FILE_LABELS } from '@/services/upload/utils/file-display-labels.server';

import { AttestationFileRejectedError } from './bank-account-errors';

const logger = createModuleLogger('BankAccountAttestationFile');

/** Ε1 (ADR-895 §6): η βεβαίωση κρατά όνομα δικαιούχου και IBAN ⇒ γεννιέται στην ΕΕ. */
const ATTESTATION_PLACEMENT = placementForNewFile({ kind: 'bank-attestation' });

const MAX_BYTES = FILE_TYPE_CONFIG['bank-attestation'].maxSize;

/** Ουδέτερο αρχικό όνομα — το όνομα που έδωσε ο άνθρωπος μπορεί να κρατά IBAN (π.χ. «GR16…pdf»). */
const NEUTRAL_FILE_STEM = 'bank-attestation';

/** Ποιος, σε ποιον χώρο, για ποιον λογαριασμό. */
export interface AttestationFileOwner {
  readonly companyId: string;
  readonly accountId: string;
  readonly uploadedBy: string;
}

/** Τα bytes, αποθηκευμένα και κλειδωμένα — η εγγραφή τους περιμένει τη συναλλαγή του καλούντα. */
export interface StoredAttestationFile {
  readonly fileId: string;
  readonly sha256: string;
  readonly sizeBytes: number;
  readonly signature: ContentSignature;
  readonly built: ReturnType<typeof buildPendingFileRecordData>;
}

/** Το έγγραφο της εγγραφής αρχείου (εταιρικό διαμέρισμα). */
export function attestationFileRef(db: Firestore, fileId: string): DocumentReference {
  return db.collection(COLLECTIONS.FILES).doc(fileId);
}

/** Κρίση στα **bytes**: άδειο · πάνω από το όριο · όχι PDF/PNG/JPEG ⇒ `AttestationFileRejectedError`. */
export function judgeAttestationBytes(bytes: Uint8Array): ContentSignature {
  if (bytes.length === 0) throw new AttestationFileRejectedError('empty');
  if (bytes.length > MAX_BYTES) throw new AttestationFileRejectedError('too-large');
  const sniff = sniffContent(bytes.subarray(0, CONTENT_SIGNATURE_HEAD_BYTES));
  const accepted = sniff !== null && sniff !== 'html'
    && (BANK_ATTESTATION_SIGNATURES as readonly string[]).includes(sniff.id);
  if (!accepted) throw new AttestationFileRejectedError('unsupported-type');
  return sniff;
}

function buildAttestationRecord(owner: AttestationFileOwner, signature: ContentSignature) {
  return buildPendingFileRecordData({
    labels: SERVER_FILE_LABELS,
    companyId: owner.companyId,
    entityType: ENTITY_TYPES.BANK_ACCOUNT,
    entityId: owner.accountId,
    domain: FILE_DOMAINS.FINANCIAL,
    category: FILE_CATEGORIES.DOCUMENTS,
    purpose: BANK_ATTESTATION_PURPOSE,
    originalFilename: `${NEUTRAL_FILE_STEM}.${signature.ext}`,
    contentType: signature.contentType,
    ext: signature.ext,
    createdBy: owner.uploadedBy,
    storagePlacement: ATTESTATION_PLACEMENT,
    fileId: generateFileId(),
  });
}

/**
 * Βήματα 1–3: κρίση → αποθήκευση μία φορά → κλείδωμα. Αποτυχία κλειδώματος ⇒ τα bytes σβήνονται και η πράξη πετά
 * (ποτέ απόδειξη χωρίς κλείδωμα).
 */
export async function storeAttestationBytes(owner: AttestationFileOwner, bytes: Uint8Array): Promise<StoredAttestationFile> {
  const signature = judgeAttestationBytes(bytes);
  const built = buildAttestationRecord(owner, signature);
  const written = await createObjectOnce(fileStorageBucket(ATTESTATION_PLACEMENT), built.storagePath, bytes, signature.contentType);
  // Νέο τυχαίο `fileId` ⇒ το κλειδί ήταν κενό· «υπήρχε» = σύγκρουση id, ποτέ υιοθέτηση ξένων bytes.
  if (written.kind !== 'created') throw new Error(`Attestation key already occupied: ${built.fileId}`);
  const stored: StoredAttestationFile = { fileId: built.fileId, sha256: await sha256Hex(bytes), sizeBytes: bytes.length, signature, built };
  try {
    await preserveObjectBytes({ storagePath: built.storagePath, storagePlacement: ATTESTATION_PLACEMENT });
  } catch (error) {
    await discardAttestationBytes(stored);
    throw error;
  }
  return stored;
}

/** Βήμα 4 (μέσα στη συναλλαγή): η εγγραφή `ready`, **ήδη** σε διατήρηση για τον λογαριασμό. */
export function createAttestationRecord(db: Firestore, tx: Transaction, stored: StoredAttestationFile, accountId: string): void {
  tx.create(attestationFileRef(db, stored.fileId), {
    ...readyFileRecordData(stored.built, { sizeBytes: stored.sizeBytes, placement: ATTESTATION_PLACEMENT, hash: stored.sha256 }),
    ...preservationFieldsAtBirth(bankAttestationProofId(accountId)),
  });
}

/** Η συναλλαγή αρνήθηκε ⇒ ξεκλείδωμα + διαγραφή. Καλύτερη προσπάθεια: ποτέ δεν πετά (η άρνηση είναι η είδηση). */
export async function discardAttestationBytes(stored: StoredAttestationFile): Promise<void> {
  const bucket = fileStorageBucket(ATTESTATION_PLACEMENT);
  try {
    await setTemporaryHold(bucket, [stored.built.storagePath], false);
    await bucket.file(stored.built.storagePath).delete({ ignoreNotFound: true });
  } catch (error) {
    logger.error('Rejected attestation bytes were not removed', { fileId: stored.fileId, error: getErrorMessage(error) });
  }
}

/**
 * Αρχειοθέτηση μέσα στη συναλλαγή του καλούντα (αντικατάσταση · απόσυρση · αρχειοθέτηση λογαριασμού). Η διατήρηση
 * **μένει**: η παλιά βεβαίωση είναι τεκμήριο του ιστορικού όσο ζει ο λογαριασμός. Ήδη αρχειοθετημένη ⇒ τίποτα.
 */
export function archiveAttestationRecord(
  tx: Transaction, ref: DocumentReference, current: Readonly<Record<string, unknown>> | undefined, uid: string,
): boolean {
  if (current === undefined || current.lifecycleState === FILE_LIFECYCLE_STATES.ARCHIVED) return false;
  tx.update(ref, archiveUpdates('archive', uid));
  return true;
}

/** Το ίχνος αρχείου μιας πράξης (ανέβασμα · αρχειοθέτηση) — στο βιβλίο του χώρου. Αποτυχία δεν ακυρώνει την πράξη. */
export async function recordAttestationFileAudit(
  fileId: string, action: 'upload' | 'archive', owner: Pick<AttestationFileOwner, 'companyId' | 'accountId' | 'uploadedBy'>,
): Promise<void> {
  try {
    await recordFileAudit({
      fileId, action, performedBy: owner.uploadedBy, companyId: owner.companyId,
      metadata: { purpose: BANK_ATTESTATION_PURPOSE, accountId: owner.accountId },
    });
  } catch (error) {
    logger.warn('Attestation file audit failed', { fileId, action, error: getErrorMessage(error) });
  }
}

/** Όλες οι βεβαιώσεις ενός λογαριασμού (τρέχουσα + αρχειοθετημένες + όσες τυχόν μπήκαν στον κάδο). */
async function accountAttestationRefs(db: Firestore, companyId: string, accountId: string): Promise<DocumentReference[]> {
  const snap = await db.collection(COLLECTIONS.FILES)
    .where('companyId', '==', companyId)
    .where('entityType', '==', ENTITY_TYPES.BANK_ACCOUNT)
    .where('entityId', '==', accountId)
    .where('purpose', '==', BANK_ATTESTATION_PURPOSE)
    .where('isDeleted', 'in', [false, true])
    .get();
  return snap.docs.map((doc) => doc.ref);
}

/** Μία βεβαίωση: απελευθέρωση της διατήρησης (βάση πρώτα) → ξεκλείδωμα bytes → εκκαθάριση εγγραφής + bytes. */
async function purgeOneAttestation(db: Firestore, ref: DocumentReference, proofId: string, performedBy: string): Promise<boolean> {
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    stagePreservationRelease(tx, ref, snap.data(), proofId);
  });
  await reconcilePreservedBytes(ref);
  const data = (await ref.get()).data();
  if (data === undefined || data.lifecycleState === FILE_LIFECYCLE_STATES.PURGED) return true;
  const storagePath = typeof data.storagePath === 'string' ? data.storagePath : undefined;
  const purged = await purgeFileRecord({ fileId: ref.id, custody: 'company', storagePath, performedBy, purgeReason: 'user_discard' });
  return purged.success;
}

/**
 * Οριστική διαγραφή λογαριασμού ⇒ οι βεβαιώσεις του φεύγουν **μετά** τη συναλλαγή της διαγραφής. Ιδεμπότητο: μια
 * επανάληψη βρίσκει ό,τι έμεινε. Αποτυχία ⇒ σφάλμα στο log, ποτέ ανατροπή της διαγραφής (ο λογαριασμός έχει ήδη φύγει).
 */
export async function purgeAccountAttestations(db: Firestore, companyId: string, accountId: string, performedBy: string): Promise<void> {
  const proofId = bankAttestationProofId(accountId);
  try {
    for (const ref of await accountAttestationRefs(db, companyId, accountId)) {
      if (!(await purgeOneAttestation(db, ref, proofId, performedBy))) {
        logger.error('Attestation of a deleted bank account was not purged', { accountId, fileId: ref.id });
      }
    }
  } catch (error) {
    logger.error('Attestations of a deleted bank account were not purged', { accountId, error: getErrorMessage(error) });
  }
}
