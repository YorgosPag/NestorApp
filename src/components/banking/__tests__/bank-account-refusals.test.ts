/**
 * ADR-963 Βήμα 8 — ΕΝΑ λεξιλόγιο αρνήσεων από τον server ως την οθόνη.
 * (1) κάθε κωδικός έχει μετάφραση και σε el ΚΑΙ σε en· (2) και οι δύο πηγές (apiClient / fetch) δίνουν τον ίδιο τύπο·
 * (3) τα τρία 409 ΔΕΝ γίνονται πια όλα «διπλό IBAN».
 */

import elBanking from '@/i18n/locales/el/banking.json';
import enBanking from '@/i18n/locales/en/banking.json';
import { ApiClientError } from '@/lib/api/api-client-types';
import { BANK_ACCOUNT_REFUSAL_CODES, isBankAccountRefusalCode } from '@/config/banking/bank-account-refusal-codes';
import {
  BankAccountMutationError, bankAccountMutationErrorFromBody, bankAccountMutationErrorOf,
} from '@/services/banking/bank-account-mutation-error';
import {
  BANK_ACCOUNT_REFUSAL_KEY, bankAccountRefusalKey, isSelfContactRequired, namedBankAccountRefusalKey, reactivatableAccountOf,
} from '../bank-account-refusals';

/** Η τιμή ενός κλειδιού με τελείες μέσα σε locale JSON, ή `undefined`. */
function lookup(locale: unknown, key: string): unknown {
  return key.split('.').reduce<unknown>(
    (node, part) => (typeof node === 'object' && node !== null ? (node as Record<string, unknown>)[part] : undefined),
    locale,
  );
}

describe('BANK_ACCOUNT_REFUSAL_KEY', () => {
  it.each(BANK_ACCOUNT_REFUSAL_CODES)('%s έχει μετάφραση σε el και en', (code) => {
    const key = BANK_ACCOUNT_REFUSAL_KEY[code];
    expect(typeof lookup(elBanking, key)).toBe('string');
    expect(typeof lookup(enBanking, key)).toBe('string');
  });

  it('το γενικό μήνυμα υπάρχει και στις δύο γλώσσες', () => {
    expect(typeof lookup(elBanking, 'refusals.saveFailed')).toBe('string');
    expect(typeof lookup(enBanking, 'refusals.saveFailed')).toBe('string');
  });
});

describe('bankAccountMutationErrorOf (Λογιστικό — apiClient)', () => {
  it('κρατά κωδικό HTTP και άρνηση από το `errorCode`', () => {
    const error = bankAccountMutationErrorOf(new ApiClientError('x', 409, 'SelfContactRequiredError'));
    expect(error).toMatchObject({ statusCode: 409, refusal: 'SelfContactRequiredError' });
  });

  it('άγνωστος κωδικός ⇒ `refusal: null` (ποτέ ψευδής ταξινόμηση)', () => {
    expect(bankAccountMutationErrorOf(new ApiClientError('x', 409, 'HTTP_409')).refusal).toBeNull();
  });

  it('μη-ApiClientError ⇒ σφάλμα δικτύου', () => {
    expect(bankAccountMutationErrorOf(new TypeError('offline'))).toMatchObject({ statusCode: null, refusal: null });
  });
});

describe('bankAccountMutationErrorFromBody (Επαφές — fetch)', () => {
  it('διαβάζει το `errorCode` του σώματος', () => {
    const error = bankAccountMutationErrorFromBody(422, { success: false, error: 'x', errorCode: 'IbanImmutableError' });
    expect(error).toMatchObject({ statusCode: 422, refusal: 'IbanImmutableError' });
  });

  it('σώμα χωρίς κωδικό ή μη-JSON ⇒ `refusal: null`', () => {
    expect(bankAccountMutationErrorFromBody(500, null).refusal).toBeNull();
    expect(bankAccountMutationErrorFromBody(500, { success: false }).refusal).toBeNull();
  });
});

describe('bankAccountRefusalKey', () => {
  it('τα τρία 409 μεταφράζονται ΧΩΡΙΣΤΑ (πριν: όλα «διπλό IBAN»)', () => {
    const keys = ['DuplicateBankAccountError', 'SelfContactRequiredError', 'LegacyBankAccountPendingMigrationError'] as const;
    const translated = keys.map((code) => bankAccountRefusalKey(new BankAccountMutationError(409, code)));
    expect(new Set(translated).size).toBe(3);
  });

  it('χωρίς άρνηση: 404 ⇒ notFound, αλλιώς γενικό', () => {
    expect(bankAccountRefusalKey(new BankAccountMutationError(404, null))).toBe('refusals.notFound');
    expect(bankAccountRefusalKey(new BankAccountMutationError(500, null))).toBe('refusals.saveFailed');
    expect(bankAccountRefusalKey(new Error('random'))).toBe('refusals.saveFailed');
  });

  it('namedBankAccountRefusalKey ⇒ `null` χωρίς ονομασμένη άρνηση', () => {
    expect(namedBankAccountRefusalKey(new BankAccountMutationError(500, null))).toBeNull();
  });

  it('isSelfContactRequired αναγνωρίζει μόνο τη δική του άρνηση', () => {
    expect(isSelfContactRequired(new BankAccountMutationError(409, 'SelfContactRequiredError'))).toBe(true);
    expect(isSelfContactRequired(new BankAccountMutationError(409, 'DuplicateBankAccountError'))).toBe(false);
  });
});

describe('isBankAccountRefusalCode', () => {
  it('δέχεται μόνο τους δηλωμένους κωδικούς', () => {
    expect(isBankAccountRefusalCode('DuplicateBankAccountError')).toBe(true);
    expect(isBankAccountRefusalCode('Duplicate')).toBe(false);
    expect(isBankAccountRefusalCode(409)).toBe(false);
  });
});

describe('«υπάρχει ήδη ανενεργός» ⇒ το id του υπάρχοντος φτάνει ως την οθόνη (ADR-963 Ε4)', () => {
  const body = { success: false, error: 'x', errorCode: 'InactiveDuplicateBankAccountError', existingAccountId: 'bacc_old' };

  it('Λογιστικό (apiClient): το id από το ωμό σώμα της άρνησης', () => {
    const error = bankAccountMutationErrorOf(
      new ApiClientError('x', 409, 'InactiveDuplicateBankAccountError', undefined, undefined, undefined, body),
    );
    expect(error).toMatchObject({ statusCode: 409, refusal: 'InactiveDuplicateBankAccountError', reactivatableAccountId: 'bacc_old' });
    expect(reactivatableAccountOf(error)).toBe('bacc_old');
  });

  it('Επαφές (fetch): το id από το σώμα', () => {
    expect(reactivatableAccountOf(bankAccountMutationErrorFromBody(409, body))).toBe('bacc_old');
  });

  it('μόνο η δική του άρνηση προσφέρει επανενεργοποίηση — ποτέ από id που έτυχε να υπάρχει στο σώμα', () => {
    const otherRefusal = bankAccountMutationErrorFromBody(409, { ...body, errorCode: 'DuplicateBankAccountError' });
    expect(reactivatableAccountOf(otherRefusal)).toBeNull();
    expect(reactivatableAccountOf(bankAccountMutationErrorFromBody(409, { ...body, existingAccountId: '' }))).toBeNull();
    expect(reactivatableAccountOf(new Error('offline'))).toBeNull();
  });
});
