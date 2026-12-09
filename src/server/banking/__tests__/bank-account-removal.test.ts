/**
 * ADR-963 §4.5.1 — ο ΕΝΑΣ γραφέας διαγραφής, πάνω στο verified fake Firestore (ADR-742 §7sexdecies).
 *
 * Κάθε άρνηση ελέγχεται ΚΑΙ ως «καμία εγγραφή» (`writeLog` κενό): διαδρομή που όφειλε να αρνηθεί και έγραψε = διαρροή.
 * Συνθετικά IBAN — κανένα πραγματικό στοιχείο.
 */

jest.mock('server-only', () => ({}));

import { FakeFirestore } from '@/test-utils/fake-firestore/fake-firestore';

const fake = new FakeFirestore();
const recordChange = jest.fn().mockResolvedValue('audit_1');

jest.mock('@/lib/firebaseAdmin', () => ({
  getAdminFirestore: () => fake,
  safeFirestoreOperation: <T>(operation: (db: unknown) => Promise<T>) => operation(fake),
}));
jest.mock('@/services/entity-audit.service', () => ({ EntityAuditService: { recordChange: (...args: unknown[]) => recordChange(...args) } }));
jest.mock('@/lib/telemetry', () => ({ createModuleLogger: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }) }));

import { COLLECTIONS, SUBCOLLECTIONS } from '@/config/firestore-collections';
import { removeCompanyBankAccount, previewCompanyBankAccountRemoval } from '../bank-account-removal.server';

const COMPANY = 'comp_test';
const OTHER_COMPANY = 'comp_other';
const CONTACT = 'cont_self';
const IDENTITIES = `${COLLECTIONS.CONTACTS}/${CONTACT}/${SUBCOLLECTIONS.BANK_ACCOUNTS}`;
const ROLES = COLLECTIONS.ACCOUNTING_BANK_ACCOUNTS;
const IBAN = 'GR1201704900000012345678901';
const ACTOR = { companyId: COMPANY, performedBy: 'uid_admin', performedByName: null };
/** Ό,τι ελέγχεται — με τη σειρά του `DELETION_REGISTRY['bank-account']`. */
const CHECKED = [COLLECTIONS.ACCOUNTING_INVOICES, COLLECTIONS.ACCOUNTING_BANK_TRANSACTIONS, COLLECTIONS.ACCOUNTING_IMPORT_BATCHES];

function seedWorkspace(): void {
  fake.seed(COLLECTIONS.COMPANIES, COMPANY, {
    selfContact: { contactId: CONTACT, linkedAt: '2026-11-28T00:00:00.000Z', linkedBy: 'uid_admin' },
  });
  fake.seed(COLLECTIONS.CONTACTS, CONTACT, { companyId: COMPANY, type: 'company' });
}

function seedIdentity(id: string, overrides: Record<string, unknown> = {}): void {
  fake.seed(IDENTITIES, id, {
    bankName: 'Τράπεζα Πειραιώς', bankCode: 'PIRBGRAA', iban: IBAN, holderName: 'ΔΟΚΙΜΗ Α.Ε.', accountType: 'business',
    currency: 'EUR', isActive: false, isPrimary: false, createdAt: '2026-11-10T00:00:00.000Z', ...overrides,
  });
}

function seedRole(id: string, overrides: Record<string, unknown> = {}): void {
  fake.seed(ROLES, id, {
    accountId: id, companyId: COMPANY, ownerContactId: CONTACT, showOnInvoices: false, isDefaultForInvoices: false,
    label: 'Δοκιμή', sortOrder: 0, createdBy: 'uid_admin', createdAt: '2026-11-10T00:00:00.000Z', updatedAt: '2026-11-10T00:00:00.000Z',
    ...overrides,
  });
}

/** Παλιό πλήρες έγγραφο του Λογιστικού (πριν τη μεταφορά, ADR-963 §6) — όπως τα 4 δοκιμαστικά της παραγωγής. */
function seedLegacy(id: string, overrides: Record<string, unknown> = {}): void {
  fake.seed(ROLES, id, {
    accountId: id, companyId: COMPANY, bankName: 'Eurobank', iban: 'GR2802600010000000012345678', label: 'ΔΟΚΙΜΗ',
    type: 'business', currency: 'EUR', isActive: false, showOnInvoices: false, isDefaultForInvoices: false, sortOrder: 3,
    holderName: 'ΔΟΚΙΜΗ Α.Ε.', createdBy: 'uid_admin', createdAt: '2026-11-10T22:40:21.038Z', ...overrides,
  });
}

function seedFrozenInvoiceUsing(accountId: string): void {
  fake.seed(COLLECTIONS.ACCOUNTING_INVOICES, 'inv_1', { companyId: COMPANY, paymentAccountIds: [accountId] });
}

beforeEach(() => {
  fake.reset();
  recordChange.mockClear();
  seedWorkspace();
});

describe('removeCompanyBankAccount — αρνήσεις (καμία εγγραφή)', () => {
  it('ενεργός ⇒ 409 ActiveBankAccountRemovalError', async () => {
    seedIdentity('bacc_a', { isActive: true });
    seedRole('bacc_a');
    await expect(removeCompanyBankAccount(ACTOR, 'bacc_a', '8901')).rejects.toMatchObject({ name: 'ActiveBankAccountRemovalError', httpStatus: 409 });
    expect(fake.writeLog()).toHaveLength(0);
    expect(fake.getData(IDENTITIES, 'bacc_a')).toBeDefined();
  });

  it('προεπιλογή (παλιό έγγραφο, ανενεργό αλλά με σημαία) ⇒ 409 DefaultBankAccountRemovalError', async () => {
    seedLegacy('bacc_legacy_default', { showOnInvoices: true, isDefaultForInvoices: true });
    await expect(removeCompanyBankAccount(ACTOR, 'bacc_legacy_default', '5678'))
      .rejects.toMatchObject({ name: 'DefaultBankAccountRemovalError', httpStatus: 409 });
    expect(fake.writeLog()).toHaveLength(0);
  });

  it('λάθος ψηφία ⇒ 422, ο server δεν εμπιστεύεται την οθόνη', async () => {
    seedIdentity('bacc_a');
    await expect(removeCompanyBankAccount(ACTOR, 'bacc_a', '0000')).rejects.toMatchObject({ name: 'RemovalConfirmationMismatchError', httpStatus: 422 });
    expect(fake.writeLog()).toHaveLength(0);
  });

  it('λογαριασμός ξένου χώρου ⇒ 404, ίδιο με ανύπαρκτο', async () => {
    seedLegacy('bacc_foreign', { companyId: OTHER_COMPANY });
    await expect(removeCompanyBankAccount(ACTOR, 'bacc_foreign', '5678')).rejects.toMatchObject({ name: 'BankAccountNotFoundError', httpStatus: 404 });
    await expect(removeCompanyBankAccount(ACTOR, 'bacc_missing', '5678')).rejects.toMatchObject({ httpStatus: 404 });
    expect(fake.writeLog()).toHaveLength(0);
  });
});

describe('removeCompanyBankAccount — αχρησιμοποίητος ⇒ οριστική διαγραφή', () => {
  it('ταυτότητα + ρόλος διαγράφονται μαζί· Ιστορικό στην επαφή με IBAN σε απόκρυψη', async () => {
    seedIdentity('bacc_a');
    seedRole('bacc_a');
    await expect(removeCompanyBankAccount(ACTOR, 'bacc_a', '8901')).resolves.toEqual({ accountId: 'bacc_a', outcome: 'deleted' });
    expect(fake.getData(IDENTITIES, 'bacc_a')).toBeUndefined();
    expect(fake.getData(ROLES, 'bacc_a')).toBeUndefined();

    expect(recordChange).toHaveBeenCalledTimes(1);
    const entry = recordChange.mock.calls[0][0] as { entityId: string; entityType: string; changes: unknown[] };
    expect(entry).toMatchObject({ entityType: 'contact', entityId: CONTACT, performedBy: 'uid_admin', companyId: COMPANY });
    expect(JSON.stringify(entry.changes)).not.toContain(IBAN);
    expect(JSON.stringify(entry.changes)).toContain('Οριστική διαγραφή');
  });

  it('παλιό έγγραφο (πριν τη μεταφορά) διαγράφεται — όπως τα δοκιμαστικά της παραγωγής', async () => {
    seedLegacy('bacc_legacy');
    await expect(removeCompanyBankAccount(ACTOR, 'bacc_legacy', '5678')).resolves.toEqual({ accountId: 'bacc_legacy', outcome: 'deleted' });
    expect(fake.getData(ROLES, 'bacc_legacy')).toBeUndefined();
  });

  it('δεύτερη φορά ⇒ 404 (ιδεμποτικό: τίποτα δεν διαγράφεται δύο φορές)', async () => {
    seedIdentity('bacc_a');
    await removeCompanyBankAccount(ACTOR, 'bacc_a', '8901');
    await expect(removeCompanyBankAccount(ACTOR, 'bacc_a', '8901')).rejects.toMatchObject({ httpStatus: 404 });
  });
});

describe('removeCompanyBankAccount — χρησιμοποιημένος ⇒ αρχειοθέτηση, ποτέ οριστική διαγραφή', () => {
  it('παραστατικό τον αναφέρει ⇒ σφραγίδα archivedAt/archivedBy, τα έγγραφα μένουν, ο ρόλος παύει να τυπώνεται', async () => {
    seedIdentity('bacc_a');
    seedRole('bacc_a');
    seedFrozenInvoiceUsing('bacc_a');
    await expect(removeCompanyBankAccount(ACTOR, 'bacc_a', '8901')).resolves.toEqual({ accountId: 'bacc_a', outcome: 'archived' });

    expect(fake.getData(IDENTITIES, 'bacc_a')).toMatchObject({ archivedBy: 'uid_admin', iban: IBAN });
    expect(fake.getData(IDENTITIES, 'bacc_a')?.archivedAt).toEqual(expect.any(String));
    expect(fake.getData(ROLES, 'bacc_a')).toMatchObject({ archivedBy: 'uid_admin', showOnInvoices: false, isDefaultForInvoices: false });
    // Το παραστατικό δεν αγγίζεται: κρατά το δικό του αντίγραφο.
    expect(fake.getData(COLLECTIONS.ACCOUNTING_INVOICES, 'inv_1')).toEqual({ companyId: COMPANY, paymentAccountIds: ['bacc_a'] });
    expect(JSON.stringify(recordChange.mock.calls[0][0])).toContain('Απόκρυψη');
  });

  it('τραπεζική κίνηση τον αναφέρει ⇒ αρχειοθέτηση (και για παλιό έγγραφο)', async () => {
    seedLegacy('bacc_legacy');
    fake.seed(COLLECTIONS.ACCOUNTING_BANK_TRANSACTIONS, 'btx_1', { companyId: COMPANY, accountId: 'bacc_legacy' });
    await expect(removeCompanyBankAccount(ACTOR, 'bacc_legacy', '5678')).resolves.toMatchObject({ outcome: 'archived' });
    expect(fake.getData(ROLES, 'bacc_legacy')?.archivedAt).toEqual(expect.any(String));
  });

  it('αρχειοθετημένος δεν φαίνεται πια: προεπισκόπηση ⇒ 404, ξανά διαγραφή ⇒ 404', async () => {
    seedIdentity('bacc_a');
    seedRole('bacc_a');
    seedFrozenInvoiceUsing('bacc_a');
    await removeCompanyBankAccount(ACTOR, 'bacc_a', '8901');
    await expect(previewCompanyBankAccountRemoval(COMPANY, 'bacc_a')).rejects.toMatchObject({ httpStatus: 404 });
    await expect(removeCompanyBankAccount(ACTOR, 'bacc_a', '8901')).rejects.toMatchObject({ httpStatus: 404 });
  });
});

describe('previewCompanyBankAccountRemoval — η ΙΔΙΑ κρίση με την εκτέλεση', () => {
  it('αχρησιμοποίητος ⇒ outcome «deleted»', async () => {
    seedIdentity('bacc_a');
    await expect(previewCompanyBankAccountRemoval(COMPANY, 'bacc_a'))
      .resolves.toEqual({ outcome: 'deleted', blockedBy: null, usageUnknown: false, usage: [], checked: CHECKED });
  });

  it('χρησιμοποιημένος ⇒ outcome «archived» + πού', async () => {
    seedIdentity('bacc_a');
    seedFrozenInvoiceUsing('bacc_a');
    const preview = await previewCompanyBankAccountRemoval(COMPANY, 'bacc_a');
    expect(preview.outcome).toBe('archived');
    expect(preview.usage).toEqual([{ collection: COLLECTIONS.ACCOUNTING_INVOICES, count: 1 }]);
  });

  it('ενεργός ⇒ blockedBy «active», καμία προσφορά διαγραφής', async () => {
    seedIdentity('bacc_a', { isActive: true });
    await expect(previewCompanyBankAccountRemoval(COMPANY, 'bacc_a')).resolves.toMatchObject({ outcome: null, blockedBy: 'active' });
  });
});

describe('ο server δεν εμπιστεύεται την προεπισκόπηση — ξανακρίνει τη στιγμή της διαγραφής', () => {
  it('προεπισκόπηση «deleted», μετά εκδόθηκε παραστατικό ⇒ η διαγραφή αρχειοθετεί, δεν σβήνει', async () => {
    seedIdentity('bacc_a');
    seedRole('bacc_a');
    await expect(previewCompanyBankAccountRemoval(COMPANY, 'bacc_a')).resolves.toMatchObject({ outcome: 'deleted' });
    seedFrozenInvoiceUsing('bacc_a');
    await expect(removeCompanyBankAccount(ACTOR, 'bacc_a', '8901')).resolves.toEqual({ accountId: 'bacc_a', outcome: 'archived' });
    expect(fake.getData(IDENTITIES, 'bacc_a')).toMatchObject({ iban: IBAN, archivedBy: 'uid_admin' });
  });

  it('προεπισκόπηση «deleted», μετά ενεργοποιήθηκε ⇒ 409, καμία εγγραφή', async () => {
    seedIdentity('bacc_a');
    await expect(previewCompanyBankAccountRemoval(COMPANY, 'bacc_a')).resolves.toMatchObject({ outcome: 'deleted' });
    fake.seed(IDENTITIES, 'bacc_a', { ...fake.getData(IDENTITIES, 'bacc_a'), isActive: true });
    fake.clearWriteLog();
    await expect(removeCompanyBankAccount(ACTOR, 'bacc_a', '8901')).rejects.toMatchObject({ name: 'ActiveBankAccountRemovalError', httpStatus: 409 });
    expect(fake.writeLog()).toHaveLength(0);
  });
});

describe('έλεγχος χρήσης που δεν ολοκληρώθηκε ⇒ ποτέ διαγραφή («δεν ξέρω» ≠ «καμία χρήση»)', () => {
  it('προεπισκόπηση: usageUnknown, καμία προσφορά, και λέει ΠΟΙΟ δεν απάντησε', async () => {
    seedIdentity('bacc_a');
    fake.failReadsIn.add(COLLECTIONS.ACCOUNTING_BANK_TRANSACTIONS);
    await expect(previewCompanyBankAccountRemoval(COMPANY, 'bacc_a')).resolves.toEqual({
      outcome: null, blockedBy: null, usageUnknown: true,
      usage: [{ collection: COLLECTIONS.ACCOUNTING_BANK_TRANSACTIONS, count: -1 }], checked: CHECKED,
    });
  });

  it('διαγραφή: το ερώτημα μέσα στη συναλλαγή πέφτει ⇒ απόρριψη, καμία εγγραφή, κανένα Ιστορικό', async () => {
    seedIdentity('bacc_a');
    seedRole('bacc_a');
    fake.failReadsIn.add(COLLECTIONS.ACCOUNTING_IMPORT_BATCHES);
    await expect(removeCompanyBankAccount(ACTOR, 'bacc_a', '8901')).rejects.toThrow();
    expect(fake.writeLog()).toHaveLength(0);
    expect(fake.getData(IDENTITIES, 'bacc_a')).toBeDefined();
    expect(fake.getData(ROLES, 'bacc_a')).toBeDefined();
    expect(recordChange).not.toHaveBeenCalled();
  });
});
