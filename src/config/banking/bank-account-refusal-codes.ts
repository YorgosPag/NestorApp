/**
 * @fileoverview Οι κωδικοί αρνήσεων του τομέα «τραπεζικός λογαριασμός» — ΜΙΑ ρίζα για server και browser (ADR-963 Βήμα 8)
 * @description Ο server ονομάζει κάθε άρνηση (`DomainRefusal.name`, `server/banking/bank-account-errors.ts`) και τη
 *   στέλνει ως `errorCode`· ο browser τη μεταφράζει από τον ΕΝΑ πίνακα (`components/banking/bank-account-refusals.ts`).
 *   Η ρίζα είναι **εδώ** (ισομορφική, χωρίς `server-only`), ώστε:
 *   - κάθε κλάση άρνησης να δηλώνει το όνομά της με `satisfies BankAccountRefusalCode` (νέα άρνηση χωρίς γραμμή ⇒ σφάλμα τύπου)·
 *   - ο πίνακας μετάφρασης να είναι `Record<BankAccountRefusalCode, …>` (νέος κωδικός χωρίς μετάφραση ⇒ σφάλμα τύπου).
 *   Πρότυπο: Stripe `error.code` / Google AIP-193 `ErrorInfo.reason` — σταθερός κωδικός, κείμενο στον client.
 * @module config/banking/bank-account-refusal-codes
 * @see ADR-963 §4.8
 */

export const BANK_ACCOUNT_REFUSAL_CODES = [
  'DuplicateBankAccountError',
  'InactiveDuplicateBankAccountError',
  'BicIbanMismatchError',
  'IbanImmutableError',
  'InactivePrimaryError',
  'InvalidBankAccountInputError',
  'BankAccountOwnerNotFoundError',
  'BankAccountNotFoundError',
  'SelfContactRequiredError',
  'UnverifiedIbanOnInvoicesError',
  'LegacyBankAccountPendingMigrationError',
  'ActiveBankAccountRemovalError',
  'DefaultBankAccountRemovalError',
  'RemovalConfirmationMismatchError',
  'AttestationFileRejectedError',
  'SelfConfirmationError',
  'PhoneNotOnFileError',
  'ReauthenticationRequiredError',
] as const;

export type BankAccountRefusalCode = (typeof BANK_ACCOUNT_REFUSAL_CODES)[number];

const CODES: ReadonlySet<string> = new Set(BANK_ACCOUNT_REFUSAL_CODES);

/**
 * Το πεδίο του σώματος άρνησης `InactiveDuplicateBankAccountError` με το id του **υπάρχοντος** ανενεργού λογαριασμού —
 * ώστε η οθόνη να προσφέρει «Επανενεργοποίηση» αντί για δεύτερο λογαριασμό (ADR-963 Ε4). Ένα όνομα για server και browser.
 */
export const REACTIVATABLE_ACCOUNT_FIELD = 'existingAccountId';

/** Το id του λογαριασμού προς επανενεργοποίηση από το σώμα μιας άρνησης, ή `null`. */
export function reactivatableAccountIdOf(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return null;
  const value = (body as Readonly<Record<string, unknown>>)[REACTIVATABLE_ACCOUNT_FIELD];
  return typeof value === 'string' && value !== '' ? value : null;
}

/** Φρουρός για τιμή που ήρθε από το δίκτυο (`ApiClientError.errorCode`, σώμα JSON). */
export function isBankAccountRefusalCode(value: unknown): value is BankAccountRefusalCode {
  return typeof value === 'string' && CODES.has(value);
}
