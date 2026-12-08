/**
 * ADR-963 Βήμα 8 — η φόρμα του Λογιστικού = κοινή ταυτότητα + ρόλος τιμολόγησης, και η πρόταση προεπιλογής.
 */

import type { BankAccountConfig } from '../../../types';
import {
  bankAccountFormErrors, bankAccountFormOf, createInputOf, emptyBankAccountForm, invoiceDefaultSuggestionOf, updateInputOf,
} from '../bank-account-form-state';

function account(id: string, overrides: Partial<BankAccountConfig> = {}): BankAccountConfig {
  return {
    accountId: id, bankName: 'Πειραιώς', iban: 'GR1601101250000000012300695', label: '', type: 'business',
    currency: 'EUR', isActive: true, bankCode: null, holderName: 'Εταιρεία', notes: null, createdAt: '2026-12-08',
    ...overrides,
  };
}

describe('invoiceDefaultSuggestionOf', () => {
  it('υπάρχει προεπιλογή ⇒ καμία πρόταση', () => {
    expect(invoiceDefaultSuggestionOf([account('a', { isDefaultForInvoices: true }), account('b')])).toBeNull();
  });

  it('χωρίς προεπιλογή ⇒ προτείνεται ο «Κύριος» της επαφής', () => {
    expect(invoiceDefaultSuggestionOf([account('a'), account('b', { isPrimary: true })])?.accountId).toBe('b');
  });

  it('χωρίς κύριο ⇒ ο πρώτος ενεργός· ανενεργοί δεν προτείνονται ποτέ', () => {
    const accounts = [account('x', { isActive: false, isPrimary: true }), account('a')];
    expect(invoiceDefaultSuggestionOf(accounts)?.accountId).toBe('a');
  });

  it('κανένας ενεργός ⇒ καμία πρόταση', () => {
    expect(invoiceDefaultSuggestionOf([account('x', { isActive: false })])).toBeNull();
  });
});

describe('form ↔ API', () => {
  it('νέα φόρμα τυπώνεται στα τιμολόγια, δικαιούχος = επωνυμία, νόμισμα EUR', () => {
    const form = emptyBankAccountForm('Εταιρεία');
    expect(form.role.showOnInvoices).toBe(true);
    expect(form.identity.holderName).toBe('Εταιρεία');
  });

  it('ο δικαιούχος είναι υποχρεωτικός στο Λογιστικό (τυπώνεται στο EPC QR)', () => {
    const form = bankAccountFormOf(account('a', { holderName: '' }), '');
    expect(bankAccountFormErrors(form, false).holderName).toBe('holderNameRequired');
  });

  it('προεπιλογή χωρίς «στα τιμολόγια» δεν στέλνεται ποτέ', () => {
    const form = bankAccountFormOf(account('a', { showOnInvoices: false, isDefaultForInvoices: true }), '');
    expect(updateInputOf(form).isDefaultForInvoices).toBe(false);
  });

  it('τύπος `other` της επαφής ⇒ `checking` στο λεξιλόγιο του Λογιστικού', () => {
    const form = bankAccountFormOf(account('a'), '');
    form.identity.accountType = 'other';
    expect(updateInputOf(form).type).toBe('checking');
  });

  it('η δημιουργία στέλνει καθαρό IBAN και EUR', () => {
    const form = emptyBankAccountForm('Εταιρεία');
    form.identity.iban = 'gr16 0110 1250 0000 0001 2300 695';
    expect(createInputOf(form)).toMatchObject({ iban: 'GR1601101250000000012300695', currency: 'EUR' });
  });
});
