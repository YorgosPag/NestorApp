/**
 * =============================================================================
 * STORAGE: ΑΠΟΤΥΠΩΜΑ ΠΕΡΙΕΧΟΜΕΝΟΥ ΣΤΟ ΑΝΕΒΑΣΜΑ (onFinalize) — ADR-899 §3.7.4
 * =============================================================================
 *
 * **Ο ΕΝΑΣ γραφέας** του `contentSha256`. Πρακτική Dropbox `content_hash` / Drive `md5Checksum`: ο **server** μετρά το
 * αποτύπωμα **κάθε** αρχείου, κάθε μεγέθους, από τα ίδια τα bytes του κάδου — ο μόνος παρατηρητής που βλέπει **κάθε**
 * δρόμο ανεβάσματος (browser · Admin routes). Ο πελάτης δεν το γράφει ποτέ (`measuredKeys()` στους κανόνες).
 *
 * 🔑 **Ξεχωριστός handler από τις διαστάσεις**, επίτηδες: άλλο γεγονός, άλλο προφίλ κόστους. Οι διαστάσεις διαβάζουν
 *   κεφαλίδα (και ως 50 MB όλο το αρχείο, για την εστίαση), με 60s· το αποτύπωμα διαβάζει **όλα** τα bytes κάθε αρχείου
 *   ως τα 2 GB, **σε ροή** (μνήμη σταθερή), με το ανώτατο χρονικό όριο event function (540s). Ένας γραφέας ανά γεγονός.
 * 🔴 **Καρφωμένη γενιά**: διαβάζονται **ακριβώς** τα bytes της γενιάς του γεγονότος. Αν το όνομα ξαναγραφτεί ή σβηστεί στο
 *   μεταξύ ⇒ 404 ⇒ έξοδος — το νέο γεγονός μετρά τα νέα bytes. Ποτέ αποτύπωμα νέων bytes κάτω από παλιό γεγονός.
 * IDEMPOTENCY: επανάληψη γεγονότος ⇒ ίδιο αποτύπωμα ⇒ `already-recorded` ⇒ καμία γραφή. Εγγραφή που δεν υπάρχει ακόμη
 *   ⇒ `no-record`· τη γεμίζει η συμπλήρωση (`/api/admin/backfill-image-dimensions`).
 * 🔒 Bytes ΕΕ μετριούνται **μόνο** στην ΕΕ: gen2 binding στην περιοχή του κάδου (`regional-storage-triggers`, ADR-895).
 *
 * @module functions/storage/content-hash-onfinalize
 * @see ../generated/lib/files/stored-content-sha256 — ο πυρήνας (κοινός με τη συμπλήρωση)
 */

import * as functions from 'firebase-functions/v1';
import * as admin from 'firebase-admin';

import type { StoredFactRecordVerdict } from '../generated/lib/files/stored-object-ownership';
import {
  contentSha256RecordUpdate,
  contentSha256RecordVerdict,
} from '../generated/lib/files/stored-content-sha256';
import { sha256OfStream } from '../generated/lib/storage/sha256-pass-through';
import { fileStorageBucketNames } from './file-record-bucket';
import { fileRecordRefOf, isNotFound, recordOnDocument } from './file-record-fact-write';
import { finalizedObjectOf, type FinalizedObject } from './finalized-object';
import { FINALIZE_RUNTIME, gen1Memory } from './finalize-runtime';

/** Το μήνυμα λέει την έκβαση — `Record` πάνω στην ένωση ⇒ νέα έκβαση χωρίς μήνυμα δεν μεταγλωττίζεται. */
const RECORD_OUTCOME: Readonly<Record<StoredFactRecordVerdict, string>> = {
  write: 'Content hash recorded',
  'already-recorded': 'Content hash: measured, record already up to date',
  'no-record': 'Content hash: measured, no file record yet',
  'not-this-object': 'Content hash: measured, record points to another object',
};

/** Το σώμα — κοινό για gen1 (κανονικός κάδος) και gen2 (ΕΕ). Κάθε αρχείο με εγγραφή· κανένα συνοδευτικό. */
export async function recordContentHashOnFinalize(object: FinalizedObject): Promise<void> {
  const { name, generation } = object;
  if (name === null || generation === null) return;
  const ref = fileRecordRefOf(name);
  if (ref === null) return;

  const file = admin.storage().bucket(object.bucket).file(name, { generation });
  const startedAt = Date.now();
  let sha256: string;
  try {
    ({ sha256 } = await sha256OfStream(file.createReadStream(), object.size));
  } catch (error) {
    // Η γενιά χάθηκε στο μεταξύ ⇒ τα bytes δεν υπάρχουν πια· το νέο γεγονός (αν υπάρξει) μετρά τα νέα.
    if (isNotFound(error)) return;
    throw error;
  }

  const verdict = await recordOnDocument(ref, { ...object, name }, {
    judge: (record, objectName) => contentSha256RecordVerdict(record, objectName, sha256),
    update: contentSha256RecordUpdate(sha256),
  });
  functions.logger.info(RECORD_OUTCOME[verdict], { name, verdict, size: object.size, ms: Date.now() - startedAt });
}

/** gen1 — ο κανονικός κάδος. Το gen2 της ΕΕ ζει στο `regional-storage-triggers.ts` (ίδιο σώμα). */
export const onContentHashFinalize = functions
  .runWith({
    timeoutSeconds: FINALIZE_RUNTIME.contentHash.timeoutSeconds,
    memory: gen1Memory(FINALIZE_RUNTIME.contentHash),
  })
  .storage.object()
  .onFinalize(async (raw) => {
    const object = finalizedObjectOf(raw, fileStorageBucketNames());
    if (object) await recordContentHashOnFinalize(object);
  });
