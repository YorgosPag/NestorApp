import 'server-only';

/**
 * @fileoverview **Η ΓΡΑΦΗ ΜΕΤΡΗΜΕΝΟΥ ΓΕΓΟΝΟΤΟΣ ΣΤΗΝ ΕΓΓΡΑΦΗ, ΣΤΗ ΣΥΜΠΛΗΡΩΣΗ** — η ΜΙΑ transaction «διάβασε · κρίνε ·
 *   γράψε μόνο αν `write`» (ADR-899 §3.7 · §3.7.4).
 * @module server/files/measured-fact-transaction
 * @related functions/storage/file-record-fact-write (`recordOnDocument` — ο δίδυμος του trigger, άλλο SDK/build) ·
 *          server/files/image-dimensions-backfill · server/files/content-sha256-backfill (οι καλούντες)
 *
 * 🔑 Η κρίση (ιδιοκτησία + ιδεμποτία) είναι του καθαρού πυρήνα κάθε γεγονότος· εδώ μόνο ότι ρωτιέται **μέσα** στην
 *   transaction, πάνω στην εγγραφή όπως είναι **τώρα** — όχι όπως ήταν όταν ξεκίνησε η μέτρηση.
 */

import type { DocumentReference, Firestore } from 'firebase-admin/firestore';

import type { StoredFactRecordVerdict } from '@/lib/files/stored-object-ownership';

/** Η εγγραφή όπως τη βλέπει ο κριτής — ωμό έγγραφο, ή `null` όταν δεν υπάρχει. */
export type MeasuredFactRecord = Readonly<Record<string, unknown>> | null;

export async function writeMeasuredFact(
  db: Firestore,
  ref: DocumentReference,
  judge: (record: MeasuredFactRecord) => StoredFactRecordVerdict,
  update: Readonly<Record<string, unknown>>,
): Promise<StoredFactRecordVerdict> {
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const verdict = judge(snap.exists ? (snap.data() ?? {}) : null);
    if (verdict === 'write') tx.update(ref, update);
    return verdict;
  });
}
