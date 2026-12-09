/**
 * @fileoverview Η ΜΙΑ αποτυχία εγγραφής τραπεζικού λογαριασμού στον browser — Επαφές και Λογιστικό (ADR-963 Βήμα 8)
 * @description Κουβαλά τον κωδικό HTTP **και** τον κωδικό άρνησης του τομέα (`errorCode`), ώστε η οθόνη να μεταφράσει
 *   (`components/banking/bank-account-refusals`) — ποτέ το κείμενο του server (N.11), ποτέ «κάθε 409 = διπλό IBAN»
 *   (υπάρχουν τρία διαφορετικά 409). Δύο πηγές, ένας τύπος: `ApiClientError` (Λογιστικό, `apiClient`) και σώμα
 *   `fetch` (Επαφές, `BankAccountsService`).
 * @module services/banking/bank-account-mutation-error
 */

import { ApiClientError } from '@/lib/api/api-client-types';
import {
  isBankAccountRefusalCode, reactivatableAccountIdOf, type BankAccountRefusalCode,
} from '@/config/banking/bank-account-refusal-codes';

export class BankAccountMutationError extends Error {
  constructor(
    /** Κωδικός HTTP, ή `null` για σφάλμα δικτύου */
    readonly statusCode: number | null,
    /** Η άρνηση του τομέα, ή `null` (βλάβη, δίκτυο, επικύρωση σχήματος) */
    readonly refusal: BankAccountRefusalCode | null,
    /** Ο υπάρχων ανενεργός λογαριασμός με το ίδιο IBAN (`InactiveDuplicateBankAccountError`), ή `null` */
    readonly reactivatableAccountId: string | null = null,
  ) {
    super(`Bank account mutation failed (${refusal ?? statusCode ?? 'network'})`);
    this.name = 'BankAccountMutationError';
  }
}

/** Από οτιδήποτε πέταξε ο `apiClient`. */
export function bankAccountMutationErrorOf(cause: unknown): BankAccountMutationError {
  if (cause instanceof BankAccountMutationError) return cause;
  if (!ApiClientError.isApiClientError(cause)) return new BankAccountMutationError(null, null);
  return new BankAccountMutationError(
    cause.statusCode, isBankAccountRefusalCode(cause.errorCode) ? cause.errorCode : null, reactivatableAccountIdOf(cause.errorBody),
  );
}

/** Από απάντηση `fetch` που δεν πέτυχε (σώμα `{ success:false, error, errorCode? }`). */
export function bankAccountMutationErrorFromBody(status: number, body: unknown): BankAccountMutationError {
  const code = typeof body === 'object' && body !== null ? (body as { readonly errorCode?: unknown }).errorCode : undefined;
  return new BankAccountMutationError(status, isBankAccountRefusalCode(code) ? code : null, reactivatableAccountIdOf(body));
}
