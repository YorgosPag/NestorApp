// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/lib/files/stored-object-ownership.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:a96eec8ee357c7ac0629be688ecb5b06188f2e222aff40975274b40fd08cf6b6

/**
 * @fileoverview 🔒 **ΑΝΗΚΕΙ Η ΜΕΤΡΗΣΗ ΣΤΗΝ ΕΓΓΡΑΦΗ;** — η ΜΙΑ κρίση ιδιοκτησίας κάθε μετρημένου γεγονότος αρχείου
 *   (ADR-899 §3.7 · §3.7.4).
 * @module lib/files/stored-object-ownership
 * @related lib/images/stored-image-dimensions (διαστάσεις · χρώμα · εστίαση · βίντεο) · lib/files/stored-content-sha256
 *          (αποτύπωμα περιεχομένου) — **όλοι** οι γραφείς μετρημένων γεγονότων ρωτούν εδώ, κανείς δεν την ξαναγράφει.
 *
 * 🔑 Μια μέτρηση περιγράφει **ένα** αντικείμενο του κάδου. Η εγγραφή την παίρνει **μόνο** αν δείχνει **αυτό** το
 *   αντικείμενο (`storagePath` = όνομα). Μικρογραφία `{id}.png_thumb.png` που μοιάζει με το αρχείο `{id}` **δεν** περνά·
 *   ούτε εγγραφή που μετακινήθηκε ή αντικαταστάθηκε στο μεταξύ.
 * ⚠️ **Καθαρό, χωρίς Node/React**: προβάλλεται στα Cloud Functions (ADR-874).
 */

/**
 * Η ετυμηγορία για την εγγραφή — **ονομασμένη**, για log και άγκυρα:
 * - `write` · `already-recorded` (ιδεμποτία: ίδια τιμή ⇒ καμία γραφή, κανένα νέο trigger)
 * - `no-record` (Admin γραφείς γράφουν την εγγραφή **μετά** το ανέβασμα — τη γεμίζει η συμπλήρωση)
 * - `not-this-object` (η εγγραφή δείχνει **άλλο** αντικείμενο — συνοδευτικό, παλιά θέση, αντικατάσταση)
 */
export type StoredFactRecordVerdict = 'write' | 'already-recorded' | 'no-record' | 'not-this-object';

/** Ό,τι χρειάζεται από την εγγραφή για την κρίση ιδιοκτησίας — δομικό. */
export interface StoredObjectOwnerSnapshot {
  readonly storagePath?: unknown;
}

/** Ανήκει η μέτρηση στην εγγραφή; `null` = ναι, κρίνε την τιμή. */
export function storedObjectOwnershipVerdict(
  record: StoredObjectOwnerSnapshot | null,
  objectName: string,
): Extract<StoredFactRecordVerdict, 'no-record' | 'not-this-object'> | null {
  if (record === null) return 'no-record';
  return record.storagePath === objectName ? null : 'not-this-object';
}
