/**
 * @fileoverview Η διαγραφή τραπεζικού λογαριασμού — ΜΙΑ ρίζα για server και browser (ADR-963 §4.5.1)
 * @description Ισομορφική (χωρίς `server-only`): τη ρωτούν ο γραφέας διαγραφής, οι αναγνώστες (Λογιστικό · Επαφές ·
 *   μεταφορά) και ο διάλογος επιβεβαίωσης.
 *
 *   - **Αρχείο, όχι κάδος**: λογαριασμός που **χρησιμοποιήθηκε** (παραστατικό · κίνηση · εισαγωγή) δεν διαγράφεται
 *     οριστικά — σφραγίζεται `archivedAt`/`archivedBy` και φεύγει από κάθε λίστα, ενώ τα παγωμένα παραστατικά κρατούν
 *     το αντίγραφό τους. Τα ονόματα των πεδίων είναι τα ίδια με την απόσυρση «ΑΡΧΕΙΟ» του `soft-delete-engine`
 *     (`lifecycle-retirements.ts` — «αποσύρθηκε, αλλά το αναφέρουν άλλοι»)· το `deletedAt` εκεί σημαίνει **κάδο**,
 *     δηλαδή μελλοντική οριστική διαγραφή — ακριβώς ό,τι δεν πρέπει να πάθει λογαριασμός με αναφορές.
 *     Η ισότητα των ονομάτων φυλάγεται από test (`bank-account-removal.test.ts`).
 *   - **Επιβεβαίωση με ψηφία** (πρότυπο GitHub «type the name to delete»): ο άνθρωπος πληκτρολογεί τα τελευταία
 *     ψηφία του IBAN· ο server τα ξαναελέγχει.
 *
 * @module config/banking/bank-account-removal
 * @see ADR-963 §4.5 · §4.5.1 · ADR-281 · ADR-329 §3.9
 */

import { cleanIBAN } from '@/types/contacts/banking';

/** Οι σφραγίδες αρχειοθέτησης — ίδια ονόματα με το `ARCHIVE` του `lifecycle-retirements`. */
export const BANK_ACCOUNT_ARCHIVE_FIELDS = { at: 'archivedAt', by: 'archivedBy' } as const;

/** Αρχειοθετημένος λογαριασμός (ταυτότητα, ρόλος ή παλιό έγγραφο) — δεν εμφανίζεται πουθενά, δεν αλλάζει. */
export function isArchivedBankAccount(data: Readonly<Record<string, unknown>> | undefined): boolean {
  const stamp = data?.[BANK_ACCOUNT_ARCHIVE_FIELDS.at];
  return stamp !== undefined && stamp !== null && stamp !== '';
}

/** Πόσα τελευταία ψηφία του IBAN πληκτρολογεί ο άνθρωπος για να επιβεβαιώσει. */
export const BANK_ACCOUNT_CONFIRMATION_DIGITS = 4;

/** Τα τελευταία ψηφία του IBAN — ό,τι πρέπει να πληκτρολογηθεί. */
export function ibanConfirmationDigits(iban: string): string {
  return cleanIBAN(iban).slice(-BANK_ACCOUNT_CONFIRMATION_DIGITS);
}

/** Ταιριάζει ό,τι πληκτρολογήθηκε; (κενά και πεζά αγνοούνται) */
export function matchesConfirmationDigits(iban: string, typed: string): boolean {
  return typed.replace(/\s+/g, '').toUpperCase() === ibanConfirmationDigits(iban);
}

/** IBAN με απόκρυψη για την επιβεβαίωση: «GR12 •••• 8901». */
export function maskIbanForConfirmation(iban: string): string {
  const clean = cleanIBAN(iban);
  return `${clean.slice(0, 4)} •••• ${ibanConfirmationDigits(clean)}`;
}

/** Τι θα γίνει: οριστική διαγραφή · αρχειοθέτηση (χρησιμοποιήθηκε) · άρνηση (πρώτα απενεργοποίηση/άλλη προεπιλογή). */
export type BankAccountRemovalOutcome = 'deleted' | 'archived';

export type BankAccountRemovalBlock = 'active' | 'default';

/** Πού χρησιμοποιήθηκε — η συλλογή που τον αναφέρει (η οθόνη τη μεταφράζει). */
export interface BankAccountUsage {
  readonly collection: string;
  /** `-1` ⇒ ο έλεγχος απέτυχε (άγνωστο — ποτέ «καμία χρήση»). */
  readonly count: number;
}

/** Η απάντηση της προεπισκόπησης `GET …/removal`. */
export interface BankAccountRemovalPreview {
  /** `null` ⇒ δεν διαγράφεται (βλ. `blockedBy` ή `usageUnknown`). */
  readonly outcome: BankAccountRemovalOutcome | null;
  readonly blockedBy: BankAccountRemovalBlock | null;
  /** Ο έλεγχος χρήσης απέτυχε — η οθόνη δεν προσφέρει διαγραφή. */
  readonly usageUnknown: boolean;
  /** Όπου βρέθηκε χρήση (`count > 0`) ή όπου ο έλεγχος απέτυχε (`count: -1`). */
  readonly usage: readonly BankAccountUsage[];
  /**
   * **Τι ελέγχθηκε** — οι συλλογές του `DELETION_REGISTRY['bank-account']`, με τη σειρά του μητρώου. Η οθόνη δείχνει
   * «Ελέγχθηκαν: …» από εδώ, ποτέ από δική της λίστα: νέα εξάρτηση στο μητρώο ⇒ φαίνεται χωρίς αλλαγή στην οθόνη.
   */
  readonly checked: readonly string[];
}

/** Η απάντηση της εκτέλεσης `POST …/removal`. */
export interface BankAccountRemovalResult {
  readonly accountId: string;
  readonly outcome: BankAccountRemovalOutcome;
}
