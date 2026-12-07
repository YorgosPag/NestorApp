// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/lib/files/stored-content-sha256.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:c1a33fef185c6c6558fc930d4d5c1aaddd314298ed0bcaddac29596b35a89c83

/**
 * @fileoverview 🧬 **ΤΟ ΑΠΟΤΥΠΩΜΑ ΠΕΡΙΕΧΟΜΕΝΟΥ ΕΝΟΣ ΑΡΧΕΙΟΥ, ΧΩΡΙΣ I/O** — «ποιο είναι το sha256 των bytes αυτού του
 *   αντικειμένου, και ανήκει στην εγγραφή;» (ADR-899 §3.7.4).
 * @module lib/files/stored-content-sha256
 * @related functions/storage/content-hash-onfinalize (στο ανέβασμα) · server/files/content-sha256-backfill (συμπλήρωση)
 *          — **οι δύο καλούντες του ίδιου πυρήνα**, μόνο το I/O τους διαφέρει · lib/storage/sha256-pass-through (η ροή)
 *          · lib/files/duplicate-content-groups (ο αναγνώστης: «ίδια bytes»)
 *
 * 🏆 **Πρακτική Dropbox `content_hash` / Drive `md5Checksum`**: ο **server** μετρά το αποτύπωμα **κάθε** αρχείου, κάθε
 *   μεγέθους· ο πελάτης **δεν** το γράφει ποτέ (κλείδωμα `measuredKeys()` στους κανόνες).
 * 🔑 **Απλό SHA-256 όλου του αρχείου** — το ΙΔΙΟ σχήμα με το `object-sha256.server` (ADR-916): ο τρίτος το ξαναϋπολογίζει
 *   με `sha256sum`. ⛔ Όχι το δέντρο 4 MiB του Dropbox (δεύτερο σχήμα = δεύτερη αλήθεια) · ⛔ όχι το MD5 του GCS (λείπει
 *   στα σύνθετα αντικείμενα, και είναι σπασμένο: δύο διαφορετικά αρχεία μπορούν να κατασκευαστούν «ίδια»).
 * 🔒 **Η μέτρηση ανήκει σε ΕΝΑ αντικείμενο** — η ΙΔΙΑ κρίση ιδιοκτησίας με κάθε μετρημένο γεγονός.
 * ⚠️ **Καθαρό, χωρίς Node/React**: προβάλλεται στα Cloud Functions (ADR-874).
 */

import { isSha256Hex } from '../hash/sha256';
import { storedObjectOwnershipVerdict, type StoredFactRecordVerdict } from './stored-object-ownership';

/** Ό,τι χρειάζεται από την εγγραφή — δομικό. */
export interface ContentSha256RecordSnapshot {
  readonly storagePath?: unknown;
  readonly contentSha256?: unknown;
}

/** Το έγκυρο αποτύπωμα της εγγραφής — ή `null` (απόν · άκυρο σχήμα: ποτέ δεν «ταιριάζει» με τίποτα). */
export function contentSha256Of(record: Pick<ContentSha256RecordSnapshot, 'contentSha256'>): string | null {
  return isSha256Hex(record.contentSha256) ? record.contentSha256 : null;
}

/** Χρειάζεται μέτρηση; με μονοπάτι αντικειμένου · χωρίς έγκυρο αποτύπωμα. */
export function needsContentSha256(record: ContentSha256RecordSnapshot): boolean {
  return typeof record.storagePath === 'string' && record.storagePath.length > 0 && contentSha256Of(record) === null;
}

/** Το πεδίο που γράφει η μέτρηση — **ένα** σημείο για trigger και συμπλήρωση. */
export function contentSha256RecordUpdate(sha256: string): { readonly contentSha256: string } {
  return { contentSha256: sha256 };
}

/** Η ετυμηγορία — ίδια ιδιοκτησία με κάθε μετρημένο γεγονός· ίδια τιμή ⇒ καμία γραφή (ιδεμποτία). */
export function contentSha256RecordVerdict(
  record: ContentSha256RecordSnapshot | null,
  objectName: string,
  sha256: string,
): StoredFactRecordVerdict {
  const ownership = storedObjectOwnershipVerdict(record, objectName);
  if (record === null || ownership !== null) return ownership ?? 'no-record';
  return record.contentSha256 === sha256 ? 'already-recorded' : 'write';
}
