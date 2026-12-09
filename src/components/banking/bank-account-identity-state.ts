/**
 * @fileoverview Η ταυτότητα ενός τραπεζικού λογαριασμού στη φόρμα — καθαρές συναρτήσεις, ΜΙΑ για Επαφές και Λογιστικό
 * @description Η ταυτότητα (IBAN · τράπεζα · BIC · δικαιούχος · τύπος · νόμισμα · στοιχεία τράπεζας · σημειώσεις) ζει
 *   στην επαφή (ADR-963 §4.1)· οι δύο οθόνες τη γράφουν με την ΙΔΙΑ φόρμα και τους ΙΔΙΟΥΣ ελέγχους. Κάθε οθόνη
 *   προσθέτει μόνο το δικό της πλαίσιο: οι Επαφές τον «Κύριο», το Λογιστικό την «Τιμολόγηση» (μοντέλο Odoo
 *   `res.partner.bank` ↔ `account.journal`).
 *
 *   Ο διακομιστής ξαναελέγχει τα πάντα· εδώ ο έλεγχος υπάρχει για να πει στον άνθρωπο **τι** λείπει, **δίπλα στο πεδίο**,
 *   πριν πατήσει (όλα τα σφάλματα μαζί — όχι ένα-ένα σε διαδοχικές υποβολές).
 * @module components/banking/bank-account-identity-state
 * @see ADR-963 §4.3 · §4.8
 */

import { bicAgreementWithIBAN, getBankByIBAN } from '@/constants/greek-banks';
import {
  cleanBIC, cleanIBAN, isValidBIC, validateIBAN,
  type AccountType, type CurrencyCode,
} from '@/types/contacts/banking';

/**
 * Από πού ήρθαν τράπεζα + BIC: `derived` = από το IBAN (τα ξαναγράφει κάθε αλλαγή IBAN) · `manual` = τα έγραψε ή τα
 * διάλεξε ο χρήστης (δεν τα αγγίζει τίποτα). Πρότυπο «παράγωγο μέχρι να το παρακάμψεις» — ποτέ μπαγιάτικο.
 */
export type BankDetailsSource = 'derived' | 'manual';

export interface BankAccountIdentityState {
  iban: string;
  bankName: string;
  bankCode: string;
  bankSource: BankDetailsSource;
  holderName: string;
  accountType: AccountType;
  currency: CurrencyCode;
  accountNumber: string;
  branch: string;
  notes: string;
}

/** Τα πεδία που μπορούν να έχουν σφάλμα. */
export type BankAccountIdentityField = 'iban' | 'bankName' | 'bankCode' | 'holderName';

/** Κλειδιά i18n (`banking:form.validation.*`). */
export type BankAccountIdentityErrorKey =
  | 'ibanInvalid' | 'bankNameRequired' | 'bicInvalid' | 'bicMismatch' | 'holderNameRequired';

export type BankAccountIdentityErrors = Partial<Record<BankAccountIdentityField, BankAccountIdentityErrorKey>>;

/** Οι κανόνες της κάθε οθόνης — ΤΙ ελέγχεται, όχι ΠΩΣ. */
export interface BankAccountIdentityRules {
  /** Νέος λογαριασμός ⇒ ελέγχεται το IBAN (μετά τη δημιουργία δεν αλλάζει ποτέ). */
  readonly isCreate: boolean;
  /** Ο δικαιούχος τυπώνεται (EPC QR «Name», EN 16931 BT-85) ⇒ υποχρεωτικός. */
  readonly holderRequired: boolean;
}

/** Ό,τι χρειάζεται η φόρμα από έναν αποθηκευμένο λογαριασμό (επαφής ή προβολής Λογιστικού). */
export interface BankAccountIdentitySource {
  readonly iban: string;
  readonly bankName: string;
  readonly bankCode?: string | null;
  readonly holderName?: string | null;
  readonly accountType: AccountType;
  readonly currency: CurrencyCode;
  readonly accountNumber?: string | null;
  readonly branch?: string | null;
  readonly notes?: string | null;
}

export function emptyBankAccountIdentity(defaultHolderName: string): BankAccountIdentityState {
  return {
    iban: '', bankName: '', bankCode: '', bankSource: 'derived', holderName: defaultHolderName,
    accountType: 'checking', currency: 'EUR', accountNumber: '', branch: '', notes: '',
  };
}

export function bankAccountIdentityOf(source: BankAccountIdentitySource, defaultHolderName: string): BankAccountIdentityState {
  return {
    // Αποθηκευμένος λογαριασμός: το IBAN κλειδώνει, άρα τράπεζα + BIC είναι πια δική του απόφαση του χρήστη.
    iban: source.iban, bankName: source.bankName, bankCode: source.bankCode ?? '', bankSource: 'manual',
    holderName: source.holderName ?? defaultHolderName, accountType: source.accountType, currency: source.currency,
    accountNumber: source.accountNumber ?? '', branch: source.branch ?? '', notes: source.notes ?? '',
  };
}

/**
 * Πληκτρολογήθηκε IBAN: όσο τράπεζα + BIC είναι **παράγωγα** (ή άδεια), ακολουθούν το νέο IBAN — και αδειάζουν αν ο
 * κατάλογος δεν το αναγνωρίζει, ώστε να μη μείνει η τράπεζα του προηγούμενου IBAN. Χειροκίνητη επιλογή δεν αγγίζεται.
 * ⚠️ Αριθμός λογαριασμού / υποκατάστημα ΔΕΝ βγαίνουν από το IBAN (το BBAN δεν είναι αριθμός λογαριασμού — ADR-963 §4.3).
 */
export function withDetectedBank(state: BankAccountIdentityState, iban: string): BankAccountIdentityState {
  const follows = state.bankSource === 'derived' || (!state.bankName.trim() && !state.bankCode.trim());
  if (!follows) return { ...state, iban };
  const bank = validateIBAN(iban).valid ? getBankByIBAN(iban) : undefined;
  return { ...state, iban, bankName: bank?.name ?? '', bankCode: bank?.code ?? '', bankSource: 'derived' };
}

/** Ο χρήστης έγραψε ή διάλεξε τράπεζα/BIC: από εδώ και πέρα δεν τα ξαναγράφει το IBAN. */
export function withManualBank(
  changes: Pick<Partial<BankAccountIdentityState>, 'bankName' | 'bankCode'>,
): Partial<BankAccountIdentityState> {
  return { ...changes, bankSource: 'manual' };
}

/** **Όλα** τα προβλήματα της ταυτότητας, ανά πεδίο (κενό αντικείμενο ⇒ έγκυρη). */
export function bankAccountIdentityErrors(
  state: BankAccountIdentityState, rules: BankAccountIdentityRules,
): BankAccountIdentityErrors {
  const errors: BankAccountIdentityErrors = {};
  if (rules.isCreate && !validateIBAN(state.iban).valid) errors.iban = 'ibanInvalid';
  if (!state.bankName.trim()) errors.bankName = 'bankNameRequired';
  const bic = state.bankCode.trim();
  if (bic && !isValidBIC(bic)) errors.bankCode = 'bicInvalid';
  else if (bic && bicAgreementWithIBAN(state.iban, bic) === 'mismatch') errors.bankCode = 'bicMismatch';
  if (rules.holderRequired && !state.holderName.trim()) errors.holderName = 'holderNameRequired';
  return errors;
}

export const hasIdentityErrors = (errors: BankAccountIdentityErrors): boolean => Object.keys(errors).length > 0;

/**
 * Από ποια πεδία της φόρμας εξαρτάται το σφάλμα κάθε πεδίου. Η ασυμφωνία BIC είναι **ζεύγος** (BIC ↔ IBAN), άρα μια
 * αλλαγή του IBAN ξανακρίνει και το BIC· η τράπεζα που ακολουθεί το IBAN (`withDetectedBank`) αλλάζει μόνη της.
 */
const ERROR_INPUTS: Readonly<Record<BankAccountIdentityField, readonly (keyof BankAccountIdentityState)[]>> = {
  iban: ['iban'],
  bankName: ['bankName'],
  bankCode: ['bankCode', 'iban'],
  holderName: ['holderName'],
};

const IDENTITY_ERROR_FIELDS = Object.keys(ERROR_INPUTS) as BankAccountIdentityField[];

/**
 * Τα σφάλματα μετά από μια αλλαγή — **ποτέ μπαγιάτικα** (ADR-963 §4.8, εύρημα Β 2026-12-08).
 *
 * «Reward early, punish late» (Baymard · NN/g · Material «error text»): κάθε πεδίο που άγγιξε η αλλαγή **ξανακρίνεται**·
 * το σφάλμα του φεύγει τη στιγμή που διορθώνεται. Πριν την πρώτη υποβολή (`rules === null`) δεν **εμφανίζεται** κανένα
 * νέο σφάλμα — ο άνθρωπος δεν τιμωρείται όσο ακόμη γράφει· μετά την υποβολή ο έλεγχος είναι ζωντανός. Πεδίο που δεν
 * άγγιξε η αλλαγή κρατά ό,τι είχε. Καθαρή συνάρτηση, ο ίδιος κριτής (`bankAccountIdentityErrors`) με την υποβολή.
 */
export function reconcileIdentityErrors(
  previous: BankAccountIdentityErrors,
  before: BankAccountIdentityState,
  after: BankAccountIdentityState,
  rules: BankAccountIdentityRules | null,
): BankAccountIdentityErrors {
  const touched = IDENTITY_ERROR_FIELDS.filter((field) => ERROR_INPUTS[field].some((input) => before[input] !== after[input]));
  if (touched.length === 0) return previous;
  const fresh = rules ? bankAccountIdentityErrors(after, rules) : {};
  const next: BankAccountIdentityErrors = { ...previous };
  for (const field of touched) {
    const key = fresh[field];
    if (key) next[field] = key;
    else delete next[field];
  }
  return next;
}

/** Τα καθαρισμένα πεδία ταυτότητας για αποστολή (κενό ⇒ `null`). */
export function cleanedBankAccountIdentity(state: BankAccountIdentityState) {
  return {
    iban: cleanIBAN(state.iban),
    bankName: state.bankName.trim(),
    bankCode: state.bankCode.trim() ? cleanBIC(state.bankCode) : null,
    holderName: state.holderName.trim() || null,
    accountType: state.accountType,
    currency: state.currency,
    accountNumber: state.accountNumber.trim() || null,
    branch: state.branch.trim() || null,
    notes: state.notes.trim() || null,
  };
}
