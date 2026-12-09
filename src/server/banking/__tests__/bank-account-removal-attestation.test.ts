/**
 * @jest-environment node
 *
 * ADR-963 §4.10 — η βεβαίωση τράπεζας ακολουθεί τον λογαριασμό στη διαγραφή του (`removeCompanyBankAccount`).
 *
 * - αρχειοθέτηση λογαριασμού ⇒ η βεβαίωση αρχειοθετείται ΣΤΗΝ ΙΔΙΑ συναλλαγή (η διατήρηση μένει, τίποτα δεν σβήνεται)·
 * - οριστική διαγραφή ⇒ `purgeAccountAttestations` καλείται ΜΕΤΑ τη συναλλαγή της διαγραφής (ο λογαριασμός έχει ήδη φύγει)·
 * - άρνηση / παλιό έγγραφο ⇒ τίποτα δεν αγγίζεται.
 * Πάνω στο verified fake Firestore. Συνθετικά IBAN.
 */

jest.mock('server-only', () => ({}));

import { FakeFirestore } from '@/test-utils/fake-firestore/fake-firestore';

const fake = new FakeFirestore();
const recordChange = jest.fn().mockResolvedValue('audit_1');
/** Τι έβλεπε η βάση τη στιγμή που κλήθηκε η εκκαθάριση — η απόδειξη ότι τρέχει ΜΕΤΑ τη διαγραφή. */
const seenAtPurge: Array<{ identityExists: boolean; fileLifecycle: unknown; filePreservedFor: unknown }> = [];
let purgeError: Error | null = null;

jest.mock('@/lib/firebaseAdmin', () => ({
  FieldValue: jest.requireActual<typeof import('firebase-admin/firestore')>('firebase-admin/firestore').FieldValue,
  getAdminFirestore: () => fake,
  safeFirestoreOperation: <T>(operation: (db: unknown) => Promise<T>) => operation(fake),
}));
jest.mock('@/services/entity-audit.service', () => ({ EntityAuditService: { recordChange: (...args: unknown[]) => recordChange(...args) } }));
jest.mock('@/lib/telemetry', () => ({ createModuleLogger: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }) }));

const purgeAccountAttestations = jest.fn();
jest.mock('../bank-account-attestation-file.server', () => ({
  ...jest.requireActual<typeof import('../bank-account-attestation-file.server')>('../bank-account-attestation-file.server'),
  purgeAccountAttestations: (...args: unknown[]) => purgeAccountAttestations(...args),
}));

import { COLLECTIONS, SUBCOLLECTIONS } from '@/config/firestore-collections';
import { removeCompanyBankAccount } from '../bank-account-removal.server';

const COMPANY = 'comp_test';
const CONTACT = 'cont_self';
const ACCOUNT = 'bacc_a';
const FILE = 'file_att';
const IDENTITIES = `${COLLECTIONS.CONTACTS}/${CONTACT}/${SUBCOLLECTIONS.BANK_ACCOUNTS}`;
const IBAN = 'GR1201704900000012345678901';
const ACTOR = { companyId: COMPANY, performedBy: 'uid_admin', performedByName: null };

function seedAccountWithAttestation(identity: Record<string, unknown> = {}, file: Record<string, unknown> = {}): void {
  fake.seed(IDENTITIES, ACCOUNT, {
    bankName: 'Τράπεζα Πειραιώς', iban: IBAN, holderName: 'ΔΟΚΙΜΗ Α.Ε.', accountType: 'business', currency: 'EUR',
    isActive: false, isPrimary: false, createdAt: '2026-11-10T00:00:00.000Z',
    verification: { attestation: {
      fileId: FILE, sha256: 'a'.repeat(64), issuedOn: '2026-11-01', uploadedAt: '2026-12-01T00:00:00.000Z', uploadedBy: 'uid_admin',
      ibanReading: 'unreadable', holderReading: 'unreadable',
    } },
    ...identity,
  });
  fake.seed(COLLECTIONS.FILES, FILE, {
    companyId: COMPANY, entityType: 'bank_account', entityId: ACCOUNT, purpose: 'bank-attestation', lifecycleState: 'active',
    preservedFor: [ACCOUNT], ...file,
  });
}

function seedFrozenInvoiceUsing(accountId: string): void {
  fake.seed(COLLECTIONS.ACCOUNTING_INVOICES, 'inv_1', { companyId: COMPANY, paymentAccountIds: [accountId] });
}

beforeEach(() => {
  fake.reset();
  recordChange.mockClear();
  purgeAccountAttestations.mockReset();
  seenAtPurge.length = 0;
  purgeError = null;
  purgeAccountAttestations.mockImplementation(async () => {
    seenAtPurge.push({
      identityExists: fake.getData(IDENTITIES, ACCOUNT) !== undefined,
      fileLifecycle: fake.getData(COLLECTIONS.FILES, FILE)?.lifecycleState,
      filePreservedFor: fake.getData(COLLECTIONS.FILES, FILE)?.preservedFor,
    });
    if (purgeError !== null) throw purgeError;
  });
  fake.seed(COLLECTIONS.COMPANIES, COMPANY, { selfContact: { contactId: CONTACT, linkedAt: '2026-11-28T00:00:00.000Z', linkedBy: 'uid_admin' } });
  fake.seed(COLLECTIONS.CONTACTS, CONTACT, { companyId: COMPANY, type: 'company' });
});

describe('αρχειοθέτηση λογαριασμού (χρησιμοποιημένος) ⇒ αρχειοθέτηση βεβαίωσης στην ίδια συναλλαγή', () => {
  it('το αρχείο αρχειοθετείται με archivedBy, η διατήρηση ΜΕΝΕΙ, η εκκαθάριση ΔΕΝ καλείται (μετάλλαξη: purge σε αρχειοθέτηση ⇒ χάνεται τεκμήριο παραστατικού)', async () => {
    seedAccountWithAttestation();
    seedFrozenInvoiceUsing(ACCOUNT);

    await expect(removeCompanyBankAccount(ACTOR, ACCOUNT, '8901')).resolves.toEqual({ accountId: ACCOUNT, outcome: 'archived' });

    expect(fake.getData(COLLECTIONS.FILES, FILE)).toMatchObject({ lifecycleState: 'archived', archivedBy: 'uid_admin', preservedFor: [ACCOUNT] });
    expect(fake.getData(IDENTITIES, ACCOUNT)).toBeDefined();
    expect(purgeAccountAttestations).not.toHaveBeenCalled();
  });

  it('λογαριασμός ΚΑΙ βεβαίωση φέρουν σφραγίδα αρχειοθέτησης μαζί (μετάλλαξη: η βεβαίωση μένει «active» δίπλα σε αρχειοθετημένο λογαριασμό)', async () => {
    seedAccountWithAttestation();
    seedFrozenInvoiceUsing(ACCOUNT);

    await removeCompanyBankAccount(ACTOR, ACCOUNT, '8901');

    expect(fake.getData(IDENTITIES, ACCOUNT)?.archivedAt).toEqual(expect.any(String));
    expect(fake.getData(COLLECTIONS.FILES, FILE)?.archivedAt).toEqual(expect.any(String));
  });

  it('ήδη αρχειοθετημένη βεβαίωση ⇒ δεν ξαναγράφεται (ιδεμπότητο — μένει ο πρώτος archivedBy)', async () => {
    seedAccountWithAttestation({}, { lifecycleState: 'archived', archivedBy: 'uid_first' });
    seedFrozenInvoiceUsing(ACCOUNT);

    await removeCompanyBankAccount(ACTOR, ACCOUNT, '8901');

    expect(fake.getData(COLLECTIONS.FILES, FILE)?.archivedBy).toBe('uid_first');
  });

  it('λογαριασμός χωρίς βεβαίωση ⇒ κανένα αρχείο δεν αγγίζεται', async () => {
    seedAccountWithAttestation({ verification: undefined });
    seedFrozenInvoiceUsing(ACCOUNT);

    await removeCompanyBankAccount(ACTOR, ACCOUNT, '8901');

    expect(fake.getData(COLLECTIONS.FILES, FILE)).toMatchObject({ lifecycleState: 'active' });
  });
});

describe('οριστική διαγραφή (αχρησιμοποίητος) ⇒ εκκαθάριση βεβαιώσεων ΜΕΤΑ τη συναλλαγή', () => {
  it('καλείται ΜΙΑ φορά με (db, χώρος, λογαριασμός, δράστης), όταν ο λογαριασμός ΕΧΕΙ ΗΔΗ φύγει (μετάλλαξη: κλήση πριν/μέσα στη συναλλαγή)', async () => {
    seedAccountWithAttestation();

    await expect(removeCompanyBankAccount(ACTOR, ACCOUNT, '8901')).resolves.toEqual({ accountId: ACCOUNT, outcome: 'deleted' });

    expect(purgeAccountAttestations).toHaveBeenCalledTimes(1);
    expect(purgeAccountAttestations).toHaveBeenCalledWith(fake, COMPANY, ACCOUNT, 'uid_admin');
    expect(seenAtPurge).toEqual([{ identityExists: false, fileLifecycle: 'active', filePreservedFor: [ACCOUNT] }]);
  });

  it('η συναλλαγή ΔΕΝ αρχειοθετεί τη βεβαίωση στην οριστική διαγραφή (η εκκαθάριση είναι αποκλειστικά του purge)', async () => {
    seedAccountWithAttestation();

    await removeCompanyBankAccount(ACTOR, ACCOUNT, '8901');

    expect(fake.getData(COLLECTIONS.FILES, FILE)).toMatchObject({ lifecycleState: 'active' });
    expect(fake.getData(COLLECTIONS.FILES, FILE)?.archivedAt).toBeUndefined();
  });

  it('η εκκαθάριση καλείται ΚΑΙ όταν ο λογαριασμός δεν είχε βεβαίωση στον δείκτη (αρχειοθετημένα/ορφανά αρχεία βρίσκονται με ερώτημα, όχι με τον δείκτη)', async () => {
    seedAccountWithAttestation({ verification: undefined });

    await removeCompanyBankAccount(ACTOR, ACCOUNT, '8901');

    expect(purgeAccountAttestations).toHaveBeenCalledTimes(1);
  });

  it('αν η εκκαθάριση πετούσε, το σφάλμα προχωρά (δεν καταπίνεται εδώ)· ο λογαριασμός έχει ήδη φύγει — το συμβόλαιο «δεν πετά» ανήκει στο purge', async () => {
    seedAccountWithAttestation();
    purgeError = new Error('purge exploded');

    await expect(removeCompanyBankAccount(ACTOR, ACCOUNT, '8901')).rejects.toThrow('purge exploded');
    expect(fake.getData(IDENTITIES, ACCOUNT)).toBeUndefined();
  });
});

describe('άρνηση / παλιό έγγραφο ⇒ καμία εκκαθάριση, κανένα αρχείο', () => {
  it.each([
    ['ενεργός λογαριασμός', { isActive: true }, '8901', 409],
    ['λάθος ψηφία', {}, '0000', 422],
  ])('%s ⇒ αρνείται, καμία εκκαθάριση/αρχειοθέτηση, το αρχείο άθικτο', async (_label, identity, digits, status) => {
    seedAccountWithAttestation(identity);
    fake.clearWriteLog();

    await expect(removeCompanyBankAccount(ACTOR, ACCOUNT, digits)).rejects.toMatchObject({ httpStatus: status });

    expect(purgeAccountAttestations).not.toHaveBeenCalled();
    expect(fake.writeLog()).toHaveLength(0);
    expect(fake.getData(COLLECTIONS.FILES, FILE)).toMatchObject({ lifecycleState: 'active', preservedFor: [ACCOUNT] });
  });

  it('παλιό πλήρες έγγραφο του Λογιστικού (πριν τη μεταφορά) ⇒ διαγράφεται χωρίς εκκαθάριση βεβαιώσεων (δεν έχει ταυτότητα)', async () => {
    fake.seed(COLLECTIONS.ACCOUNTING_BANK_ACCOUNTS, 'bacc_legacy', {
      accountId: 'bacc_legacy', companyId: COMPANY, bankName: 'Eurobank', iban: 'GR2802600010000000012345678', label: 'ΔΟΚΙΜΗ',
      type: 'business', currency: 'EUR', isActive: false, showOnInvoices: false, isDefaultForInvoices: false, sortOrder: 3,
      holderName: 'ΔΟΚΙΜΗ Α.Ε.', createdBy: 'uid_admin', createdAt: '2026-11-10T22:40:21.038Z',
    });

    await expect(removeCompanyBankAccount(ACTOR, 'bacc_legacy', '5678')).resolves.toEqual({ accountId: 'bacc_legacy', outcome: 'deleted' });

    expect(purgeAccountAttestations).not.toHaveBeenCalled();
  });
});
