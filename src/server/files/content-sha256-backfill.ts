import 'server-only';

/**
 * @fileoverview 🧬 **ΣΥΜΠΛΗΡΩΣΗ ΑΠΟΤΥΠΩΜΑΤΟΣ ΠΕΡΙΕΧΟΜΕΝΟΥ** — ό,τι ανέβηκε πριν από τον trigger `onContentHashFinalize`, ή
 *   του οποίου η εγγραφή γράφτηκε **μετά** το ανέβασμα (ADR-899 §3.7.4).
 * @module server/files/content-sha256-backfill
 * @related server/files/image-dimensions-backfill (ο ΕΝΑΣ βρόχος συμπλήρωσης μετρημένων γεγονότων — καλεί αυτό) ·
 *          functions/storage/content-hash-onfinalize (ίδιος πυρήνας `lib/files/stored-content-sha256`, ίδια ετυμηγορία —
 *          μόνο το I/O διαφέρει) · server/storage/object-sha256.server (η ΜΙΑ ανάγνωση καρφωμένης γενιάς σε ροή)
 *
 * 🔑 **Ιδεμπότητη, μόνο όπου λείπει**: εγγραφή με έγκυρο αποτύπωμα δεν διαβάζεται καν (`needsContentSha256`).
 * 🔑 **`storagePlacement`-aware**: ο κάδος από το `fileRecordBucket` (ADR-895) — άγνωστη θέση ⇒ ονομασμένη παράλειψη.
 * 🔑 **Καρφωμένη γενιά**: η γενιά που λιστάρεται είναι αυτή που διαβάζεται (`sha256OfStoredObject`)· αν αλλάξει στο μεταξύ
 *   ⇒ `absent`, ποτέ αποτύπωμα νέων bytes. Η ετυμηγορία μέσα στην transaction ξαναρωτά «δείχνει ακόμη αυτό το αντικείμενο;».
 * ⛔ **Το GET (`dryRun`) δεν διαβάζει bytes**: μετρά υποψήφιους — το αποτύπωμα ενός κάδου θα ήταν το κατέβασμα όλου του.
 */

import type { Bucket } from '@google-cloud/storage';
import type { DocumentReference, Firestore } from 'firebase-admin/firestore';

import {
  contentSha256RecordUpdate,
  contentSha256RecordVerdict,
  type ContentSha256RecordSnapshot,
} from '@/lib/files/stored-content-sha256';
import type { StoredFactRecordVerdict } from '@/lib/files/stored-object-ownership';
import { fileRecordBucket } from '@/server/files/file-record-bucket';
import { writeMeasuredFact } from '@/server/files/measured-fact-transaction';
import { sha256OfStoredObject } from '@/server/storage/object-sha256.server';
import { statObjects } from '@/server/storage/placement-copy';

/** Ό,τι διαβάζει η συμπλήρωση από μια εγγραφή — δομικό. */
export interface ContentSha256BackfillCandidate extends ContentSha256RecordSnapshot {
  readonly storagePlacement?: unknown;
}

/** Η έκβαση **ανά εγγραφή** — κλειστό σύνολο, για την αναφορά. */
export type ContentSha256BackfillOutcome = StoredFactRecordVerdict | 'absent' | 'unknown-placement';

/**
 * **Μία εγγραφή.** `dryRun` ⇒ μόνο «θα μετριόταν» (`write`), **καμία** ανάγνωση bytes και καμία γραφή. Ποτέ δεν πετά για
 * «κακό αρχείο» — μόνο για βλάβη υποδομής, που ο καλών καταγράφει ανά εγγραφή.
 */
export async function backfillContentSha256(
  db: Firestore,
  ref: DocumentReference,
  record: ContentSha256BackfillCandidate,
  dryRun: boolean,
): Promise<ContentSha256BackfillOutcome> {
  if (dryRun) return 'write';
  const path = record.storagePath as string;
  let bucket: Bucket;
  try {
    bucket = fileRecordBucket(record);
  } catch {
    return 'unknown-placement';
  }
  const [file] = await statObjects(bucket, [path]);
  if (file === undefined) return 'absent';
  const measured = await sha256OfStoredObject(file);
  if (measured.kind === 'absent') return 'absent';
  return writeMeasuredFact(
    db,
    ref,
    (stored) => contentSha256RecordVerdict(stored, path, measured.sha256),
    contentSha256RecordUpdate(measured.sha256),
  );
}
