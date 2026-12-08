/**
 * @fileoverview Επικύρωση πεδίων τραπεζικού λογαριασμού — εισαγωγή & μερική ενημέρωση
 *
 * Εξήχθη από το `bank-accounts-server.service.ts` όταν εκείνο πέρασε τις 500
 * γραμμές (N.7.1). Είναι **καθαρές** συναρτήσεις: κανένα Firestore, κανένας
 * μισθωτής, καμία καταγραφή — άρα ελέγχονται χωρίς να στηθεί υπηρεσία.
 */

import 'server-only';

import {
  validateIBAN, isCurrencyCode, isValidBIC, LENIENT_IBAN_ERROR_CODES, type IBANErrorCode,
} from '@/types/contacts/banking';
import type { BankAccountInput, BankAccountUpdate } from '@/types/contacts/banking';
import { bicAgreementWithIBAN } from '@/constants/greek-banks';

/** Σφάλμα IBAN ως σταθερό αγγλικό μήνυμα με κωδικό — ο browser μεταφράζει τον κωδικό (`banking:iban.errors.*`). */
function ibanError(code: IBANErrorCode | undefined): string {
  return `iban is not a valid IBAN (${code ?? 'invalid'})`;
}

/**
 * Ο BIC (αν δόθηκε) πρέπει να είναι έγκυρος κατά ISO 9362 **και** να ανήκει στην τράπεζα του IBAN — ο ΙΔΙΟΣ κανόνας με
 * το Λογιστικό (`bicAgreementWithIBAN`, κατάλογος `greek-banks`· άγνωστη τράπεζα ⇒ δεκτό). Το `PIABORAA` σε IBAN
 * Πειραιώς απορρίπτεται (ADR-963 §4.3).
 */
function bicErrorFor(iban: string, bankCode: string | null | undefined): string | null {
  if (bankCode === undefined || bankCode === null || bankCode.trim() === '') return null;
  if (!isValidBIC(bankCode)) return 'bankCode is not a valid BIC (ISO 9362)';
  return bicAgreementWithIBAN(iban, bankCode) === 'mismatch' ? 'The BIC does not belong to the bank of this IBAN' : null;
}

/**
 * Validate bank account input fields.
 * @param skipChecksumValidation - When true (AI extraction flows), MOD97 failure is a soft warning
 *   rather than a hard block. Format/length errors still fail hard.
 * Returns null on success, or an error string.
 */
export function validateAccountInput(
  data: BankAccountInput,
  skipChecksumValidation = false,
): string | null {
  if (!data.bankName || typeof data.bankName !== 'string' || data.bankName.trim().length === 0) {
    return 'bankName is required';
  }

  if (!data.iban || typeof data.iban !== 'string') {
    return 'iban is required';
  }

  const ibanResult = validateIBAN(data.iban);
  if (!ibanResult.valid) {
    const isLenientBypassable =
      ibanResult.errorCode !== undefined && LENIENT_IBAN_ERROR_CODES.has(ibanResult.errorCode);
    if (!(skipChecksumValidation && isLenientBypassable)) {
      return ibanError(ibanResult.errorCode);
    }
    // Allow through — caller annotates with ibanChecksumWarning flag
  }

  const bicError = bicErrorFor(data.iban, data.bankCode);
  if (bicError) return bicError;

  if (!isCurrencyCode(data.currency)) {
    return `Invalid currency: ${data.currency}`;
  }

  return null;
}

/**
 * Validate partial update fields.
 * Returns null on success, or an error string.
 */
export function validateAccountUpdate(data: BankAccountUpdate): string | null {
  if (data.bankName !== undefined) {
    if (typeof data.bankName !== 'string' || data.bankName.trim().length === 0) {
      return 'bankName must be a non-empty string';
    }
  }

  if (data.iban !== undefined) {
    if (typeof data.iban !== 'string') {
      return 'iban must be a string';
    }
    const ibanResult = validateIBAN(data.iban);
    if (!ibanResult.valid) {
      return ibanError(ibanResult.errorCode);
    }
  }

  // Ο BIC κρίνεται απέναντι στο IBAN της ίδιας αλλαγής· μόνο-BIC αλλαγή την κρίνει ο γραφέας απέναντι στο αποθηκευμένο.
  if (data.bankCode !== undefined && data.bankCode !== null && data.bankCode.trim() !== '' && !isValidBIC(data.bankCode)) {
    return 'bankCode is not a valid BIC (ISO 9362)';
  }
  if (data.iban !== undefined) {
    const bicError = bicErrorFor(data.iban, data.bankCode);
    if (bicError) return bicError;
  }

  if (data.currency !== undefined && !isCurrencyCode(data.currency)) {
    return `Invalid currency: ${data.currency}`;
  }

  return null;
}
