/**
 * **Υπάρχει αντικείμενο να δοθεί;** — ο ΕΝΑΣ κανόνας (ADR-862 Φ0 Β8 · ADR-880 §6 #4).
 *
 * Διαγραμμένο ή χωρίς `storagePath` ⇒ όχι. Το ρωτά η ουρά της λήψης (`owned-file-bytes` → `deliverRecordBytes`) **και**
 * όποιος απαντά από το έγγραφο χωρίς να κατεβάσει (`owned-file-insight-route`, `fromRecord`): ένα αρχείο που η λήψη θα
 * αρνιόταν δεν αποκτά απάντηση από άλλη πόρτα.
 *
 * Καθαρό, χωρίς εισαγωγές — ώστε οι άγκυρες των διαδρομών να τρέχουν τον **πραγματικό** κανόνα, όχι αντίγραφό του.
 *
 * @module app/api/files/_shared/deliverable-record
 */

export interface DeliverableRecordFields {
  readonly isDeleted?: boolean;
  readonly storagePath?: string;
}

/** Type guard: `true` ⇒ το `storagePath` είναι μη κενό string. */
export function recordHasDeliverableBytes<R extends DeliverableRecordFields>(
  data: R,
): data is R & { readonly storagePath: string } {
  if (data.isDeleted === true) return false;
  return data.storagePath !== undefined && data.storagePath.length > 0;
}
