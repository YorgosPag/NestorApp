/**
 * ADR-963 §4.5.1 — η ΜΙΑ κρίση της διαγραφής, η πόρτα των διαχειριστών και η ρίζα «αρχείο / ψηφία».
 * Καθαρά: καμία βάση.
 */

jest.mock('server-only', () => ({}));

import {
  BANK_ACCOUNT_ARCHIVE_FIELDS, ibanConfirmationDigits, isArchivedBankAccount, maskIbanForConfirmation,
  matchesConfirmationDigits,
} from '@/config/banking/bank-account-removal';
import { ARCHIVE } from '@/lib/firestore/lifecycle-retirements';
import { decideBoundaryCeiling } from '@/lib/auth/route-policy-ceiling';
import type { GlobalRole } from '@/lib/auth/types';
import { BANK_ACCOUNT_REMOVAL_POLICY, decideBankAccountRemoval } from '../bank-account-removal-policy';

const INACTIVE = { isActive: false, showOnInvoices: false, isDefaultForInvoices: false };
const UNUSED = [{ collection: 'accounting_invoices', count: 0 }, { collection: 'accounting_bank_transactions', count: 0 }];
const USED = [{ collection: 'accounting_invoices', count: 1 }, { collection: 'accounting_bank_transactions', count: 0 }];

describe('decideBankAccountRemoval', () => {
  it('ενεργός ⇒ άρνηση «πρώτα απενεργοποίηση» — ακόμη κι αν δεν χρησιμοποιήθηκε', () => {
    expect(decideBankAccountRemoval({ ...INACTIVE, isActive: true }, UNUSED)).toEqual({ kind: 'blocked', by: 'active' });
  });

  it('ενεργός ΚΑΙ προεπιλογή ⇒ η άρνηση λέει πρώτα «απενεργοποίηση»', () => {
    const subject = { isActive: true, showOnInvoices: true, isDefaultForInvoices: true };
    expect(decideBankAccountRemoval(subject, UNUSED)).toEqual({ kind: 'blocked', by: 'active' });
  });

  it('προεπιλογή τιμολογίων ⇒ άρνηση «πρώτα άλλος ως προεπιλογή»', () => {
    expect(decideBankAccountRemoval({ ...INACTIVE, isDefaultForInvoices: true }, UNUSED)).toEqual({ kind: 'blocked', by: 'default' });
  });

  it('τυπώνεται στα τιμολόγια ⇒ άρνηση (παλιό έγγραφο με ασυνεπείς σημαίες)', () => {
    expect(decideBankAccountRemoval({ ...INACTIVE, showOnInvoices: true }, UNUSED)).toEqual({ kind: 'blocked', by: 'default' });
  });

  it('αχρησιμοποίητος ⇒ οριστική διαγραφή', () => {
    expect(decideBankAccountRemoval(INACTIVE, UNUSED)).toEqual({ kind: 'allowed', outcome: 'deleted' });
    expect(decideBankAccountRemoval(INACTIVE, [])).toEqual({ kind: 'allowed', outcome: 'deleted' });
  });

  it('χρησιμοποιημένος ⇒ αρχειοθέτηση, ποτέ οριστική διαγραφή', () => {
    expect(decideBankAccountRemoval(INACTIVE, USED)).toEqual({ kind: 'allowed', outcome: 'archived' });
  });

  it('ο έλεγχος χρήσης απέτυχε ⇒ «δεν ξέρω», ποτέ «καμία χρήση»', () => {
    expect(decideBankAccountRemoval(INACTIVE, [{ collection: 'accounting_invoices', count: -1 }])).toEqual({ kind: 'usage-unknown' });
  });
});

describe('BANK_ACCOUNT_REMOVAL_POLICY — μόνο διαχειριστές της εταιρείας', () => {
  const verdictOf = (globalRole: GlobalRole) => decideBoundaryCeiling({ globalRole, mfaEnrolled: false }, BANK_ACCOUNT_REMOVAL_POLICY).verdict;

  it.each<GlobalRole>(['company_admin', 'super_admin'])('%s ⇒ επιτρέπεται', (role) => {
    expect(verdictOf(role)).toBe('granted');
  });

  it.each<GlobalRole>(['internal_user', 'external_user'])('%s (χωρίς δικαίωμα) ⇒ άρνηση στην πόρτα', (role) => {
    expect(verdictOf(role)).toBe('denied-role-ceiling');
  });
});

describe('ρίζα αρχειοθέτησης / επιβεβαίωσης', () => {
  it('τα πεδία αρχειοθέτησης είναι ΤΑ ΙΔΙΑ με το ARCHIVE του soft-delete engine (όχι τα πεδία του κάδου)', () => {
    expect(BANK_ACCOUNT_ARCHIVE_FIELDS).toEqual({ at: ARCHIVE.atField, by: ARCHIVE.byField });
  });

  it('isArchivedBankAccount: μόνο με σφραγίδα', () => {
    expect(isArchivedBankAccount({ archivedAt: '2026-12-08T10:00:00.000Z' })).toBe(true);
    expect(isArchivedBankAccount({ archivedAt: null })).toBe(false);
    expect(isArchivedBankAccount({ isActive: false })).toBe(false);
    expect(isArchivedBankAccount(undefined)).toBe(false);
  });

  it('ψηφία επιβεβαίωσης = τα 4 τελευταία του IBAN· κενά/πεζά αγνοούνται', () => {
    const iban = 'GR12 0170 4900 0000 1234 5678 901';
    expect(ibanConfirmationDigits(iban)).toBe('8901');
    expect(matchesConfirmationDigits(iban, ' 89 01 ')).toBe(true);
    expect(matchesConfirmationDigits(iban, '8902')).toBe(false);
    expect(matchesConfirmationDigits(iban, '')).toBe(false);
  });

  it('απόκρυψη: «GR12 •••• 8901» — ποτέ το μεσαίο τμήμα', () => {
    expect(maskIbanForConfirmation('GR1201704900000012345678901')).toBe('GR12 •••• 8901');
  });
});
