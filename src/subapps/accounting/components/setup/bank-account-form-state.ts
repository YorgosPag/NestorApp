/**
 * @fileoverview Κατάσταση της φόρμας τραπεζικού λογαριασμού **της εταιρείας** — καθαρές συναρτήσεις (ADR-963 §4.8)
 * @description = η ΚΟΙΝΗ ταυτότητα (`components/banking/bank-account-identity-state`, ίδια με τις Επαφές) + ο ρόλος
 *   τιμολόγησης (στα τιμολόγια · προεπιλογή · εσωτερική ετικέτα) — το «journal» του Odoo πάνω στο `res.partner.bank`.
 *   Από/προς `BankAccountConfig` (προβολή) και `CreateBankAccountInput`/`UpdateBankAccountInput` (API Λογιστικού).
 *   Ο διακομιστής ξαναελέγχει τα πάντα· εδώ ο έλεγχος λέει στον άνθρωπο **τι** λείπει πριν πατήσει.
 */

import {
  bankAccountIdentityErrors, bankAccountIdentityOf, cleanedBankAccountIdentity, emptyBankAccountIdentity,
  type BankAccountIdentityErrors, type BankAccountIdentityRules, type BankAccountIdentityState,
} from '@/components/banking/bank-account-identity-state';
import {
  BANK_ACCOUNT_TYPES,
  type BankAccountConfig, type BankAccountType, type CreateBankAccountInput, type UpdateBankAccountInput,
} from '../../types';

/** Ο ρόλος τιμολόγησης — ό,τι ανήκει στο Λογιστικό, όχι στην επαφή. */
export interface InvoiceRoleFormState {
  label: string;
  showOnInvoices: boolean;
  isDefaultForInvoices: boolean;
}

export interface BankAccountFormState {
  identity: BankAccountIdentityState;
  role: InvoiceRoleFormState;
}

/** Νέος λογαριασμός: τυπώνεται στα τιμολόγια — ο πρώτος γίνεται αυτόματα και προεπιλεγμένος (από τον γραφέα). */
export function emptyBankAccountForm(defaultHolderName: string): BankAccountFormState {
  return {
    identity: { ...emptyBankAccountIdentity(defaultHolderName), accountType: 'business' },
    role: { label: '', showOnInvoices: true, isDefaultForInvoices: false },
  };
}

export function bankAccountFormOf(account: BankAccountConfig, defaultHolderName: string): BankAccountFormState {
  return {
    identity: bankAccountIdentityOf({ ...account, accountType: account.type }, defaultHolderName),
    role: {
      label: account.label,
      showOnInvoices: account.showOnInvoices === true,
      isDefaultForInvoices: account.isDefaultForInvoices === true,
    },
  };
}

/** Οι κανόνες της φόρμας του Λογιστικού. Ο δικαιούχος τυπώνεται (EPC QR) ⇒ υποχρεωτικός. */
export function bankAccountFormRules(isCreate: boolean): BankAccountIdentityRules {
  return { isCreate, holderRequired: true };
}

/** Τα προβλήματα της φόρμας ανά πεδίο — ο ίδιος κριτής με τους ίδιους κανόνες. */
export function bankAccountFormErrors(form: BankAccountFormState, isCreate: boolean): BankAccountIdentityErrors {
  return bankAccountIdentityErrors(form.identity, bankAccountFormRules(isCreate));
}

/** Φρουρός: ο τύπος της επαφής ανήκει στο λεξιλόγιο του Λογιστικού; (το `other` της επαφής δεν ανήκει) */
export function isBankAccountType(value: string): value is BankAccountType {
  return (BANK_ACCOUNT_TYPES as readonly string[]).includes(value);
}

export function updateInputOf(form: BankAccountFormState): Required<Omit<UpdateBankAccountInput, 'sortOrder'>> {
  const identity = cleanedBankAccountIdentity(form.identity);
  return {
    bankName: identity.bankName,
    bankCode: identity.bankCode,
    holderName: identity.holderName ?? '',
    label: form.role.label.trim(),
    type: isBankAccountType(identity.accountType) ? identity.accountType : 'checking',
    showOnInvoices: form.role.showOnInvoices,
    isDefaultForInvoices: form.role.showOnInvoices && form.role.isDefaultForInvoices,
    notes: identity.notes,
  };
}

export function createInputOf(form: BankAccountFormState): CreateBankAccountInput {
  return { ...updateInputOf(form), iban: cleanedBankAccountIdentity(form.identity).iban, currency: 'EUR' };
}

/**
 * Η πρόταση προεπιλογής (ADR-963 §4.8): όταν **κανένας** ενεργός λογαριασμός δεν είναι προεπιλογή τιμολογίων,
 * προτείνεται ο «Κύριος» της επαφής (αλλιώς ο πρώτος ενεργός). Ένας προεπιλεγμένος υπάρχει ⇒ `null` (καμία πρόταση).
 * Ποτέ αυτόματη εφαρμογή — ο λογαριασμός που τυπώνεται είναι στόχος BEC· αποφασίζει ο άνθρωπος με ένα κλικ.
 */
export function invoiceDefaultSuggestionOf(accounts: readonly BankAccountConfig[]): BankAccountConfig | null {
  const active = accounts.filter((account) => account.isActive);
  if (active.length === 0 || active.some((account) => account.isDefaultForInvoices === true)) return null;
  return active.find((account) => account.isPrimary === true) ?? active[0];
}
