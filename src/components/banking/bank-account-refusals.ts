/**
 * @fileoverview Οι αρνήσεις των τραπεζικών λογαριασμών στην οθόνη — ο ΕΝΑΣ πίνακας κωδικός → κλειδί i18n (ADR-963 Βήμα 8)
 * @description Κοινός για Επαφές και Λογιστικό. `Record<BankAccountRefusalCode, …>` ⇒ νέα άρνηση στον server χωρίς
 *   μετάφραση εδώ = σφάλμα τύπου. Χωρίς κωδικό (βλάβη, δίκτυο, παλιός server) ⇒ γενικό μήνυμα κατά HTTP.
 *   Πρότυπο: `settings/company/self-contact/self-contact-refusals.ts` (ADR-951).
 * @module components/banking/bank-account-refusals
 */

import type { BankAccountRefusalCode } from '@/config/banking/bank-account-refusal-codes';
import { BankAccountMutationError } from '@/services/banking/bank-account-mutation-error';

/** Κλειδιά του namespace `banking`. */
export const BANK_ACCOUNT_REFUSAL_KEY: Readonly<Record<BankAccountRefusalCode, string>> = {
  DuplicateBankAccountError: 'refusals.duplicateIban',
  InactiveDuplicateBankAccountError: 'refusals.inactiveDuplicateIban',
  BicIbanMismatchError: 'refusals.bicMismatch',
  IbanImmutableError: 'refusals.ibanImmutable',
  InactivePrimaryError: 'refusals.inactivePrimary',
  InvalidBankAccountInputError: 'refusals.invalidInput',
  BankAccountOwnerNotFoundError: 'refusals.ownerNotFound',
  BankAccountNotFoundError: 'refusals.notFound',
  SelfContactRequiredError: 'refusals.selfContactRequired',
  UnverifiedIbanOnInvoicesError: 'refusals.unverifiedIban',
  LegacyBankAccountPendingMigrationError: 'refusals.pendingMigration',
  ActiveBankAccountRemovalError: 'refusals.activeAccountRemoval',
  DefaultBankAccountRemovalError: 'refusals.defaultAccountRemoval',
  RemovalConfirmationMismatchError: 'refusals.removalConfirmationMismatch',
  AttestationFileRejectedError: 'refusals.attestationFileRejected',
  SelfConfirmationError: 'refusals.selfConfirmation',
  PhoneNotOnFileError: 'refusals.phoneNotOnFile',
  ReauthenticationRequiredError: 'refusals.reauthenticationRequired',
};

const FALLBACK_KEY = 'refusals.saveFailed';
const NOT_FOUND_KEY = 'refusals.notFound';

/** Το κλειδί (`banking:`) της **ονομασμένης** άρνησης, ή `null` (βλάβη · δίκτυο) — για οθόνες με δικό τους γενικό μήνυμα. */
export function namedBankAccountRefusalKey(cause: unknown): string | null {
  return cause instanceof BankAccountMutationError && cause.refusal !== null ? BANK_ACCOUNT_REFUSAL_KEY[cause.refusal] : null;
}

/** Το κλειδί (`banking:`) για ό,τι πέταξε μια εγγραφή λογαριασμού — πάντα κάποιο μήνυμα. */
export function bankAccountRefusalKey(cause: unknown): string {
  const named = namedBankAccountRefusalKey(cause);
  if (named !== null) return named;
  return cause instanceof BankAccountMutationError && cause.statusCode === 404 ? NOT_FOUND_KEY : FALLBACK_KEY;
}

/**
 * Η άρνηση λέει «υπάρχει ήδη **ανενεργός** με αυτό το IBAN» ⇒ το id του, ώστε η οθόνη να προσφέρει επανενεργοποίηση
 * (ADR-963 Ε4 — ένας λογαριασμός ανά IBAN, ποτέ δεύτερος). Κάθε άλλη αποτυχία ⇒ `null`.
 */
export function reactivatableAccountOf(cause: unknown): string | null {
  return cause instanceof BankAccountMutationError && cause.refusal === 'InactiveDuplicateBankAccountError'
    ? cause.reactivatableAccountId
    : null;
}

/** Η άρνηση ζητά πρόσφατη σύνδεση — η οθόνη ανοίγει την επιβεβαίωση ταυτότητας και ξαναστέλνει (ADR-963 §4.10). */
export function isReauthenticationRequired(cause: unknown): boolean {
  return cause instanceof BankAccountMutationError && cause.refusal === 'ReauthenticationRequiredError';
}

/** Η άρνηση ζητά σύνδεση επαφής χώρου (ADR-951) — η οθόνη δείχνει την κάρτα σύνδεσης, όχι μόνο μήνυμα. */
export function isSelfContactRequired(cause: unknown): boolean {
  return cause instanceof BankAccountMutationError && cause.refusal === 'SelfContactRequiredError';
}
