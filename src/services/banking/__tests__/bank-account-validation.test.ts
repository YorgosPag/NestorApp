/**
 * ADR-963 §4.3 — οι Επαφές κρίνουν τον BIC με τον ΙΔΙΟ κανόνα με το Λογιστικό (μορφή ISO 9362 + τράπεζα του IBAN).
 */

jest.mock('server-only', () => ({}));

import { validateAccountInput, validateAccountUpdate } from '../bank-account-validation';
import { createEmptyBankAccount, type BankAccountInput } from '@/types/contacts/banking';

const PIRAEUS_IBAN = 'GR1201704900000012345678901';

function input(overrides: Partial<BankAccountInput>): BankAccountInput {
  return { ...createEmptyBankAccount(), bankName: 'Τράπεζα Πειραιώς', iban: PIRAEUS_IBAN, ...overrides };
}

describe('validateAccountInput (ADR-963)', () => {
  it('δέχεται IBAN Πειραιώς με BIC PIRBGRAA', () => {
    expect(validateAccountInput(input({ bankCode: 'PIRBGRAA' }))).toBeNull();
  });

  it('δέχεται χωρίς BIC', () => {
    expect(validateAccountInput(input({ bankCode: undefined }))).toBeNull();
  });

  it('απορρίπτει PIABORAA σε IBAN Πειραιώς (περιστατικό 2026-12-08)', () => {
    expect(validateAccountInput(input({ bankCode: 'PIABORAA' }))).toMatch(/does not belong to the bank/);
  });

  it('απορρίπτει BIC άλλης τράπεζας (Εθνική σε IBAN Πειραιώς)', () => {
    expect(validateAccountInput(input({ bankCode: 'ETHNGRAA' }))).toMatch(/does not belong to the bank/);
  });

  it('απορρίπτει BIC λάθος μορφής', () => {
    expect(validateAccountInput(input({ bankCode: 'PIRB' }))).toMatch(/ISO 9362/);
  });

  it('λάθος ψηφία ελέγχου ⇒ σφάλμα με κωδικό, όχι ελληνικό κείμενο', () => {
    expect(validateAccountInput(input({ iban: 'GR1301704900000012345678901' }))).toBe('iban is not a valid IBAN (checksum)');
  });

  it('AI-lenient: checksum περνά, άγνωστη χώρα όχι', () => {
    expect(validateAccountInput(input({ iban: 'GR1301704900000012345678901' }), true)).toBeNull();
    expect(validateAccountInput(input({ iban: 'US64SVBKUS6S3300958879' }), true)).toBe('iban is not a valid IBAN (country)');
  });
});

describe('validateAccountUpdate (ADR-963)', () => {
  it('αλλαγή IBAN + BIC κρίνονται μαζί', () => {
    expect(validateAccountUpdate({ iban: PIRAEUS_IBAN, bankCode: 'PIABORAA' })).toMatch(/does not belong to the bank/);
    expect(validateAccountUpdate({ iban: PIRAEUS_IBAN, bankCode: 'PIRBGRAA' })).toBeNull();
  });

  it('μόνο BIC: τουλάχιστον η μορφή', () => {
    expect(validateAccountUpdate({ bankCode: 'X' })).toMatch(/ISO 9362/);
  });
});
