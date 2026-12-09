import 'server-only';

/**
 * @fileoverview Η ΜΙΑ απάντηση άρνησης/βλάβης των διαδρομών τραπεζικών λογαριασμών των Επαφών (ADR-963 Βήμα 8)
 * @description Ίδιος φάκελος με το Λογιστικό: `errorCode` = το όνομα της άρνησης του τομέα (`DuplicateBankAccountError`,
 *   `IbanImmutableError` …), ώστε ο browser να μεταφράσει από τον ΕΝΑ πίνακα (`components/banking/bank-account-refusals`)
 *   — ποτέ το αγγλικό κείμενο του server στην οθόνη (N.11). Βλάβη (500) ⇒ χωρίς κωδικό.
 * @module api/contacts/[contactId]/bank-accounts/bank-account-refusal-response
 */

import { NextResponse } from 'next/server';

import type { BankAccountServiceResult } from '@/services/banking/bank-accounts-server.service';

/** Αποτυχημένο αποτέλεσμα της υπηρεσίας (στενεμένο με `!result.success`). */
type FailedResult = Extract<BankAccountServiceResult<unknown>, { success: false }>;

/** Η απάντηση μιας αποτυχίας — άρνηση με `errorCode`, βλάβη χωρίς. */
export function bankAccountRefusalResponse(failure: FailedResult): NextResponse {
  return NextResponse.json(
    {
      ...failure.details,
      success: false, error: failure.error, ...(failure.code !== undefined && { errorCode: failure.code }),
    },
    { status: failure.status },
  );
}

/** Η απάντηση άρνησης/βλάβης της υπηρεσίας — `null` όταν η πράξη πέτυχε. */
export function bankAccountServiceFailure<T>(result: BankAccountServiceResult<T>): NextResponse | null {
  return result.success ? null : bankAccountRefusalResponse(result);
}
