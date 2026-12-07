/**
 * =============================================================================
 * STORAGE: Η ΓΡΑΦΗ ΜΕΤΡΗΜΕΝΟΥ ΓΕΓΟΝΟΤΟΣ ΣΤΗΝ ΕΓΓΡΑΦΗ ΑΡΧΕΙΟΥ — ADR-899 §3.7 · §3.7.4
 * =============================================================================
 *
 * Ό,τι κοινό έχουν **όλοι** οι handlers «νέο αντικείμενο ⇒ γεγονός στην εγγραφή»: διαστάσεις/χρώμα/εστίαση/βίντεο
 * (`image-dimensions-onfinalize`) και αποτύπωμα περιεχομένου (`content-hash-onfinalize`). Μία φορά εδώ:
 * - **ποια εγγραφή** ίσως κατέχει το αντικείμενο (`fileRecordRefOf`)
 * - **η transaction** που γράφει μόνο αν η εγγραφή δείχνει **αυτό** το αντικείμενο **στον ίδιο κάδο** (`recordOnDocument`)
 * - **η ανάγνωση** καρφωμένης γενιάς που λέει «χάθηκε» αντί να πετά (`downloadOrNull`)
 *
 * Η κρίση της **τιμής** (ιδεμποτία, ιδιοκτησία) είναι του καθαρού πυρήνα κάθε γεγονότος· εδώ μόνο το I/O.
 *
 * @module functions/storage/file-record-fact-write
 */

import * as admin from 'firebase-admin';

import { COLLECTIONS } from '../config/firestore-collections';
import { STORAGE_PATH_SEGMENTS } from '../generated/config/domain-constants';
import { isFileCompanionObjectName } from '../generated/lib/files/file-companion-objects';
import { fileStorageBucketNameOf } from '../generated/lib/files/file-storage-placement';
import type { StoredFactRecordVerdict } from '../generated/lib/files/stored-object-ownership';
import { fileStorageBucketNames } from './file-record-bucket';
import type { FinalizedObject } from './finalized-object';

/** Η εγγραφή που **ίσως** κατέχει το αντικείμενο — η ιδιοκτησία κρίνεται μετά, από το `storagePath` της. */
export interface FileRecordRef {
  readonly collection: string;
  readonly fileId: string;
}

/**
 * Ρίζα κατόχου ⇒ συλλογή εγγραφών (ADR-866 §5.2 — κάτοπτρο του `FILE_COLLECTION` της εφαρμογής: `company` ⇒ `FILES`,
 * `personal` ⇒ `FILES_PERSONAL`). Ρητά `COLLECTIONS.X`: η προβολή (ADR-874) υπολογίζει τα κλειδιά από **αυτή** τη μορφή.
 */
const RECORD_COLLECTION_OF_ROOT: Readonly<Record<string, string>> = {
  [STORAGE_PATH_SEGMENTS.COMPANIES]: COLLECTIONS.FILES,
  [STORAGE_PATH_SEGMENTS.PEOPLE]: COLLECTIONS.FILES_PERSONAL,
};

/**
 * `{companies|people}/{owner}/…/files/{fileId}.{ext}` ⇒ εγγραφή υποψήφια. Τα μονοπάτια αρχείων είναι **μόνο IDs**
 * (ADR-031), άρα το όνομα ως την πρώτη τελεία είναι η ταυτότητα. Κάθε άλλο σχήμα (avatar, υφές, συνοδευτικά) ⇒ `null` —
 * κανένα κατέβασμα για αντικείμενο που δεν έχει εγγραφή να ενημερώσει.
 * 🔴 Τα συνοδευτικά ζουν **στον ίδιο φάκελο** (`file_x_thumb.webp`): χωρίς το μητρώο, το «ως την πρώτη τελεία» έβγαζε
 * εγγραφή-φάντασμα `file_x_thumb` ⇒ λήψη + `sharp` + metadata + transaction για **κάθε** μικρογραφία (ADR-899 §9 θέμα 6).
 */
export function fileRecordRefOf(objectName: string): FileRecordRef | null {
  if (isFileCompanionObjectName(objectName)) return null;
  const segments = objectName.split('/');
  const collection = RECORD_COLLECTION_OF_ROOT[segments[0]];
  if (collection === undefined || segments.length < 4) return null;
  if (segments[segments.length - 2] !== STORAGE_PATH_SEGMENTS.FILES) return null;
  const fileId = segments[segments.length - 1].split('.')[0];
  return fileId ? { collection, fileId } : null;
}

export type StorageFile = ReturnType<ReturnType<ReturnType<typeof admin.storage>['bucket']>['file']>;

export const isNotFound = (error: unknown): boolean => (error as { code?: number }).code === 404;

/** Ανάγνωση της καρφωμένης γενιάς — `null` = το αντικείμενο δεν υπάρχει πια (overwrite/διαγραφή). */
export async function downloadOrNull(file: StorageFile, range?: { start: number; end: number }): Promise<Uint8Array | null> {
  try {
    const [bytes] = await file.download(range);
    return bytes;
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

/** Η εγγραφή όπως τη βλέπει ο κριτής — ωμό έγγραφο, ή `null` όταν δεν υπάρχει. */
export type RecordSnapshot = Readonly<Record<string, unknown>>;

/** Η κρίση του πυρήνα για **ένα** γεγονός + τα πεδία που γράφει. */
export interface RecordWrite {
  readonly judge: (record: RecordSnapshot | null, objectName: string) => StoredFactRecordVerdict;
  readonly update: Readonly<Record<string, unknown>>;
}

/** Η εγγραφή ζει στον κάδο του γεγονότος; Άγνωστη θέση ⇒ όχι (fail-closed, ποτέ μαντεψιά). */
function recordLivesIn(record: Record<string, unknown>, bucketName: string): boolean {
  try {
    return fileStorageBucketNameOf(record, fileStorageBucketNames()) === bucketName;
  } catch {
    return false;
  }
}

/** Η γραφή — transaction, κρίση από τον πυρήνα + ίδιος κάδος. */
export async function recordOnDocument(
  ref: FileRecordRef,
  object: FinalizedObject & { readonly name: string },
  write: RecordWrite,
): Promise<StoredFactRecordVerdict> {
  const db = admin.firestore();
  const docRef = db.collection(ref.collection).doc(ref.fileId);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(docRef);
    const record = snap.exists ? (snap.data() ?? {}) : null;
    if (record !== null && !recordLivesIn(record, object.bucket)) return 'not-this-object';
    const verdict = write.judge(record, object.name);
    if (verdict === 'write') tx.update(docRef, write.update);
    return verdict;
  });
}
