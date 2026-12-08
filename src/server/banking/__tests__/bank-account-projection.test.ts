/**
 * ADR-963 §4.1 · §6 — η προβολή του Λογιστικού: ταυτότητα ⨝ ρόλος, με τα παλιά έγγραφα της μετάβασης.
 * Όλα τα IBAN είναι δοκιμαστικά (έγκυρα mod-97 δεν χρειάζονται — η προβολή δεν επικυρώνει).
 */

import {
  composeBankAccount, invoiceRoleOf, isLegacyAccountingDocument, projectCompanyBankAccounts,
  type IdentityRecord, type RoleDocument,
} from '../bank-account-projection';

const OWNER = 'cont_owner';

function identity(id: string, overrides: Partial<IdentityRecord> = {}): IdentityRecord {
  return {
    id, bankName: 'Τράπεζα', bankCode: 'PIRBGRAA', iban: `GR00TEST${id}`, holderName: 'Δικαιούχος',
    accountType: 'checking', currency: 'EUR', isActive: true, isPrimary: false, notes: null,
    ibanChecksumWarning: false, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: null, ...overrides,
  };
}

function role(id: string, data: Record<string, unknown> = {}): RoleDocument {
  return {
    id,
    data: {
      accountId: id, companyId: 'comp_a', ownerContactId: OWNER, showOnInvoices: true, isDefaultForInvoices: true,
      label: 'Κύριος', sortOrder: 0, createdBy: 'u1', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '', ...data,
    },
  };
}

function legacy(id: string, iban: string, data: Record<string, unknown> = {}): RoleDocument {
  return { id, data: { accountId: id, iban, bankName: 'Παλιά', isActive: true, showOnInvoices: true, isDefaultForInvoices: true, createdAt: '2026-01-01', ...data } };
}

describe('isLegacyAccountingDocument / invoiceRoleOf', () => {
  it('παλιό έγγραφο = έγγραφο με δικό του IBAN', () => {
    expect(isLegacyAccountingDocument(legacy('a', 'GR00X').data)).toBe(true);
    expect(isLegacyAccountingDocument(role('a').data)).toBe(false);
  });

  it('ρόλος άλλου κατόχου (άλλαξε η επαφή του χώρου) ⇒ αγνοείται', () => {
    expect(invoiceRoleOf(role('a', { ownerContactId: 'cont_other' }), OWNER)).toBeNull();
    expect(invoiceRoleOf(role('a'), null)).toBeNull();
    expect(invoiceRoleOf(role('a'), OWNER)?.showOnInvoices).toBe(true);
  });
});

describe('composeBankAccount', () => {
  it('στοιχεία από την ταυτότητα, τιμολόγηση από τον ρόλο', () => {
    const roleView = invoiceRoleOf(role('a', { label: 'Είσπραξη', sortOrder: 3 }), OWNER);
    const account = composeBankAccount(identity('a', { bankName: 'Πειραιώς' }), roleView);
    expect(account).toMatchObject({
      accountId: 'a', bankName: 'Πειραιώς', label: 'Είσπραξη', sortOrder: 3, showOnInvoices: true, isDefaultForInvoices: true,
    });
  });

  it('§4.3: IBAN χωρίς επαλήθευση (AI) ΠΟΤΕ δεν τυπώνεται — ό,τι κι αν λέει ο ρόλος', () => {
    const account = composeBankAccount(identity('a', { ibanChecksumWarning: true }), invoiceRoleOf(role('a'), OWNER));
    expect(account.showOnInvoices).toBe(false);
    expect(account.isDefaultForInvoices).toBe(false);
  });

  it('ανενεργή ταυτότητα δεν τυπώνεται', () => {
    const account = composeBankAccount(identity('a', { isActive: false }), invoiceRoleOf(role('a'), OWNER));
    expect(account.showOnInvoices).toBe(false);
  });

  it('ταυτότητα χωρίς ρόλο ⇒ δεν τυπώνεται, κενή ετικέτα', () => {
    expect(composeBankAccount(identity('a'), null)).toMatchObject({ showOnInvoices: false, isDefaultForInvoices: false, label: '' });
  });

  it('άγνωστος τύπος της επαφής (`other`) ⇒ `checking` στην προβολή', () => {
    expect(composeBankAccount(identity('a', { accountType: 'other' }), null).type).toBe('checking');
  });
});

describe('projectCompanyBankAccounts — μετάβαση', () => {
  it('κάθε λογαριασμός ΜΙΑ φορά: ταυτότητα χωρίς ρόλο σκιάζεται από ενεργό παλιό με το ίδιο IBAN', () => {
    const result = projectCompanyBankAccounts({
      ownerContactId: OWNER, identities: [identity('new', { iban: 'GR00SAME' })], roles: [legacy('old', 'GR00SAME')],
    });
    expect(result.map((a) => a.accountId)).toEqual(['old']);
  });

  it('μετά τη μεταφορά (ρόλος στο ίδιο id) η ταυτότητα κερδίζει και το παλιό με `supersededBy` κρύβεται', () => {
    const result = projectCompanyBankAccounts({
      ownerContactId: OWNER,
      identities: [identity('new', { iban: 'GR00SAME' })],
      roles: [role('new'), legacy('old', 'GR00SAME', { isActive: false, supersededBy: 'new' })],
    });
    expect(result.map((a) => a.accountId)).toEqual(['new']);
  });

  it('ανενεργό παλιό ΔΕΝ σκιάζει ταυτότητα· παλιό με ίδιο id ταυτότητας δεν εμφανίζεται δεύτερη φορά', () => {
    const result = projectCompanyBankAccounts({
      ownerContactId: OWNER,
      identities: [identity('a', { iban: 'GR00ONE' }), identity('b', { iban: 'GR00TWO' })],
      roles: [legacy('x', 'GR00ONE', { isActive: false }), legacy('b', 'GR00TWO')],
    });
    expect(result.map((a) => a.accountId).sort()).toEqual(['a', 'b', 'x']);
  });

  it('χώρος χωρίς επαφή ⇒ μόνο τα παλιά έγγραφα', () => {
    const result = projectCompanyBankAccounts({ ownerContactId: null, identities: [], roles: [legacy('old', 'GR00A'), role('r')] });
    expect(result.map((a) => a.accountId)).toEqual(['old']);
  });
});
