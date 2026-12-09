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

/** Φρουρός για τιμή που ήρθε από το δίκτυο (`ApiClientError.errorCode`, σώμα JSON). */
export function isBankAccountRefusalCode(value: unknown): value is BankAccountRefusalCode {
  return typeof value === 'string' && CODES.has(value);
}
