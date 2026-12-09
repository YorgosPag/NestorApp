/**
 * @jest-environment node
 *
 * ADR-963 §4.10 — ο ορχηστρωτής της βεβαίωσης τράπεζας: ανέβασμα · αντικατάσταση · απόσυρση · άνοιγμα.
 *
 * Πάνω στο verified fake Firestore, με τον ΠΡΑΓΜΑΤΙΚΟ γραφέα ταυτότητας (`stageVerificationWrite`) και τα πραγματικά
 * αρχεία bytes. Πλαστά: μόνο ο κάδος, το ίχνος (EntityAuditService) και η υπογραφή συνδέσμου.
 * Κάθε άρνηση ελέγχεται και ως «καμία εγγραφή». Συνθετικά στοιχεία — κανένα πραγματικό IBAN.
 */

jest.mock('server-only', () => ({}));

import { setImmediate } from 'node:timers';
import { FakeFirestore } from '@/test-utils/fake-firestore/fake-firestore';

const fake = new FakeFirestore();
const calls: string[] = [];
let onCreateObject: (() => void) | null = null;
let signed: { url: string } | { error: 'NOT_FOUND' | 'UNAVAILABLE' } = { url: 'https://signed.example/att' };

const createObjectOnce = jest.fn();
const setTemporaryHold = jest.fn();
const bucketDelete = jest.fn();
const recordChange = jest.fn();
const recordFileAudit = jest.fn();
const signedUrlOfFileRecord = jest.fn();
const readBankAttestation = jest.fn();

const BUCKET = { name: 'eu-bucket', file: (path: string) => ({ delete: (opts: unknown) => bucketDelete(path, opts) }) };

jest.mock('@/lib/firebaseAdmin', () => ({
  FieldValue: jest.requireActual<typeof import('firebase-admin/firestore')>('firebase-admin/firestore').FieldValue,
  getAdminFirestore: () => fake,
  safeFirestoreOperation: <T>(operation: (db: unknown) => Promise<T>) => operation(fake),
}));
jest.mock('@/lib/telemetry', () => ({ createModuleLogger: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }) }));
jest.mock('@/services/entity-audit.service', () => ({ EntityAuditService: { recordChange: (...args: unknown[]) => recordChange(...args) } }));
jest.mock('@/server/files/file-record-bucket', () => ({ fileStorageBucket: () => BUCKET, fileRecordBucket: () => BUCKET }));
jest.mock('@/server/storage/create-object-once.server', () => ({ createObjectOnce: (...args: unknown[]) => createObjectOnce(...args) }));
jest.mock('@/services/file-record/file-hold.service', () => ({ setTemporaryHold: (...args: unknown[]) => setTemporaryHold(...args) }));
jest.mock('@/services/file-audit-admin.service', () => ({ recordFileAudit: (...args: unknown[]) => recordFileAudit(...args) }));
jest.mock('@/server/files/file-record-signed-url', () => ({ signedUrlOfFileRecord: (...args: unknown[]) => signedUrlOfFileRecord(...args) }));
// Η ανάγνωση (OCR/PDF) έχει δικό της test (`bank-account-attestation-reading.test.ts`)· εδώ μόνο τι κάνει ο πυρήνας με αυτήν.
jest.mock('../bank-account-attestation-reading.server', () => ({ readBankAttestation: (...args: unknown[]) => readBankAttestation(...args) }));

import { COLLECTIONS, SUBCOLLECTIONS } from '@/config/firestore-collections';
import {
  attachBankAccountAttestation, bankAccountAttestationUrl, withdrawBankAccountAttestation,
  type BankAccountOwnerLocator,
} from '../bank-account-attestation.server';
import { verificationOf, verificationStateOf } from '@/config/banking/bank-account-verification';

const COMPANY = 'comp_test';
const OTHER_COMPANY = 'comp_other';
const SELF = 'cont_self';
const FOREIGN_CONTACT = 'cont_foreign';
const ACCOUNT = 'bacc_a';
const IBAN = 'GR1201704900000012345678901';
const ACTOR = { companyId: COMPANY, performedBy: 'uid_admin', performedByName: 'admin@example.test' };
const IDENTITIES = (contactId: string) => `${COLLECTIONS.CONTACTS}/${contactId}/${SUBCOLLECTIONS.BANK_ACCOUNTS}`;
const COMPANY_OWNER: BankAccountOwnerLocator = { kind: 'company' };
const CONTACT_OWNER: BankAccountOwnerLocator = { kind: 'contact', contactId: SELF };

const ascii = (text: string): number[] => Array.from(text, (c) => c.charCodeAt(0));
const PDF = new Uint8Array([...ascii('%PDF-1.7\n'), 1, 2, 3]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const EXE = new Uint8Array([...ascii('MZ'), 0x90, 0, 3, 0, 0, 0, 4, 0]);
const ISSUED_ON = '2026-11-01';

function seedWorkspace(): void {
  fake.seed(COLLECTIONS.COMPANIES, COMPANY, { selfContact: { contactId: SELF, linkedAt: '2026-11-28T00:00:00.000Z', linkedBy: 'uid_admin' } });
  fake.seed(COLLECTIONS.CONTACTS, SELF, { companyId: COMPANY, type: 'company' });
  fake.seed(COLLECTIONS.CONTACTS, FOREIGN_CONTACT, { companyId: OTHER_COMPANY, type: 'company' });
}

function seedIdentity(contactId: string, id: string, overrides: Record<string, unknown> = {}): void {
  fake.seed(IDENTITIES(contactId), id, {
    bankName: 'Τράπεζα Πειραιώς', iban: IBAN, holderName: 'ΔΟΚΙΜΗ Α.Ε.', accountType: 'business', currency: 'EUR',
    isActive: true, isPrimary: true, companyId: contactId === FOREIGN_CONTACT ? OTHER_COMPANY : COMPANY, ...overrides,
  });
}

const attestationOfAccount = (contactId = SELF, id = ACCOUNT) =>
  verificationOf(fake.getData(IDENTITIES(contactId), id))?.attestation;

const filesOf = () => Object.entries(fake.getAllDocs(COLLECTIONS.FILES));

/** Ήδη ανεβασμένη βεβαίωση (έγγραφο αρχείου + δείκτης στην ταυτότητα). */
function seedAttestation(fileId: string, overrides: Record<string, unknown> = {}): void {
  fake.seed(COLLECTIONS.FILES, fileId, {
    companyId: COMPANY, entityType: 'bank_account', entityId: ACCOUNT, purpose: 'bank-attestation', lifecycleState: 'active',
    preservedFor: [ACCOUNT], storagePath: `companies/${COMPANY}/entities/bank_account/${ACCOUNT}/files/${fileId}.pdf`, ext: 'pdf',
    ...overrides,
  });
  seedIdentity(SELF, ACCOUNT, {
    verification: { attestation: {
      fileId, sha256: 'a'.repeat(64), issuedOn: ISSUED_ON, uploadedAt: '2026-12-01T00:00:00.000Z', uploadedBy: 'uid_admin',
      ibanReading: 'unreadable', holderReading: 'unreadable',
    } },
  });
}

beforeEach(() => {
  fake.reset();
  calls.length = 0;
  onCreateObject = null;
  signed = { url: 'https://signed.example/att' };
  jest.clearAllMocks();
  createObjectOnce.mockImplementation(async () => { calls.push('create'); onCreateObject?.(); return { kind: 'created' }; });
  setTemporaryHold.mockImplementation(async (_b: unknown, _p: unknown, hold: boolean) => { calls.push(hold ? 'hold-on' : 'hold-off'); });
  bucketDelete.mockImplementation(async () => { calls.push('bucket-delete'); });
  recordChange.mockResolvedValue('audit_1');
  recordFileAudit.mockResolvedValue(undefined);
  signedUrlOfFileRecord.mockImplementation(async () => { calls.push('sign'); return signed; });
  readBankAttestation.mockImplementation(async () => { calls.push('read'); return { ibanReading: 'unreadable', holderReading: 'unreadable' }; });
  seedWorkspace();
});

describe('attachBankAccountAttestation — αρνήσεις ΠΡΙΝ γραφτεί έστω ένα byte', () => {
  it.each(['', '2026-13-40', '2999-01-01', '09/12/2026'])('ημερομηνία έκδοσης %j ⇒ 400 InvalidBankAccountInputError, καμία επαφή με κάδο/βάση', async (issuedOn) => {
    seedIdentity(SELF, ACCOUNT);
    await expect(attachBankAccountAttestation(ACTOR, COMPANY_OWNER, ACCOUNT, { bytes: PDF, issuedOn }))
      .rejects.toMatchObject({ name: 'InvalidBankAccountInputError', httpStatus: 400 });
    expect(createObjectOnce).not.toHaveBeenCalled();
    expect(fake.writeLog()).toHaveLength(0);
  });

  it('ανύπαρκτος λογαριασμός ⇒ 404 ΧΩΡΙΣ να γραφτούν bytes (μετάλλαξη: ο έλεγχος ύπαρξης μετά την αποθήκευση)', async () => {
    await expect(attachBankAccountAttestation(ACTOR, COMPANY_OWNER, 'bacc_missing', { bytes: PDF, issuedOn: ISSUED_ON }))
      .rejects.toMatchObject({ name: 'BankAccountNotFoundError', httpStatus: 404 });
    expect(createObjectOnce).not.toHaveBeenCalled();
    expect(fake.writeLog()).toHaveLength(0);
  });

  it('αρχειοθετημένος λογαριασμός ⇒ 404 όπως ο ανύπαρκτος, χωρίς bytes', async () => {
    seedIdentity(SELF, ACCOUNT, { archivedAt: '2026-12-01T00:00:00.000Z', archivedBy: 'uid_admin' });
    await expect(attachBankAccountAttestation(ACTOR, COMPANY_OWNER, ACCOUNT, { bytes: PDF, issuedOn: ISSUED_ON }))
      .rejects.toMatchObject({ httpStatus: 404 });
    expect(createObjectOnce).not.toHaveBeenCalled();
  });

  it('επαφή ΞΕΝΟΥ χώρου μέσω locator contact ⇒ 404 owner-not-found, καμία εγγραφή (μετάλλαξη: εμπιστοσύνη στο contactId της διαδρομής)', async () => {
    seedIdentity(FOREIGN_CONTACT, ACCOUNT);
    await expect(attachBankAccountAttestation(ACTOR, { kind: 'contact', contactId: FOREIGN_CONTACT }, ACCOUNT, { bytes: PDF, issuedOn: ISSUED_ON }))
      .rejects.toMatchObject({ name: 'BankAccountOwnerNotFoundError', httpStatus: 404 });
    expect(createObjectOnce).not.toHaveBeenCalled();
    expect(fake.writeLog()).toHaveLength(0);
    expect(attestationOfAccount(FOREIGN_CONTACT)).toBeUndefined();
  });

  it('χώρος χωρίς επαφή-χώρου μέσω locator company ⇒ 409 SelfContactRequired, χωρίς bytes', async () => {
    fake.reset();
    seedIdentity(SELF, ACCOUNT);
    await expect(attachBankAccountAttestation(ACTOR, COMPANY_OWNER, ACCOUNT, { bytes: PDF, issuedOn: ISSUED_ON }))
      .rejects.toMatchObject({ name: 'SelfContactRequiredError', httpStatus: 409 });
    expect(createObjectOnce).not.toHaveBeenCalled();
  });

  it('εκτελέσιμο με όνομα pdf ⇒ 422 AttestationFileRejected, ο κάδος δεν αγγίζεται και η βάση δεν γράφεται', async () => {
    seedIdentity(SELF, ACCOUNT);
    fake.clearWriteLog();
    await expect(attachBankAccountAttestation(ACTOR, COMPANY_OWNER, ACCOUNT, { bytes: EXE, issuedOn: ISSUED_ON }))
      .rejects.toMatchObject({ name: 'AttestationFileRejectedError', httpStatus: 422, defect: 'unsupported-type' });
    expect(calls).toEqual([]);
    expect(fake.writeLog()).toHaveLength(0);
  });
});

describe('attachBankAccountAttestation — επιτυχές ανέβασμα', () => {
  it('αρχείο ready σε διατήρηση + δείκτης στην ταυτότητα + κατάσταση «attested» (ΠΟΤΕ confirmed) + readings «unreadable»', async () => {
    seedIdentity(SELF, ACCOUNT);
    const result = await attachBankAccountAttestation(ACTOR, COMPANY_OWNER, ACCOUNT, { bytes: PDF, issuedOn: ISSUED_ON });

    expect(result.accountId).toBe(ACCOUNT);
    expect(result.attestation).toMatchObject({ issuedOn: ISSUED_ON, uploadedBy: 'uid_admin', ibanReading: 'unreadable', holderReading: 'unreadable' });
    expect(filesOf()).toHaveLength(1);
    const [fileId, file] = filesOf()[0];
    expect(fileId).toBe(result.attestation.fileId);
    expect(file).toMatchObject({ status: 'ready', purpose: 'bank-attestation', entityType: 'bank_account', entityId: ACCOUNT, companyId: COMPANY, preservedFor: [ACCOUNT], hash: result.attestation.sha256 });
    expect(attestationOfAccount()).toEqual(result.attestation);
    expect(verificationStateOf(verificationOf(fake.getData(IDENTITIES(SELF), ACCOUNT)))).toBe('attested');
    expect(calls.indexOf('create')).toBeLessThan(calls.indexOf('hold-on'));
  });

  it('το IBAN της ταυτότητας ΔΕΝ αγγίζεται (μετάλλαξη: η επαλήθευση «μεταφέρεται»/ξαναγράφει τον IBAN)', async () => {
    seedIdentity(SELF, ACCOUNT);
    await attachBankAccountAttestation(ACTOR, COMPANY_OWNER, ACCOUNT, { bytes: PNG, issuedOn: ISSUED_ON });
    expect(fake.getData(IDENTITIES(SELF), ACCOUNT)).toMatchObject({ iban: IBAN, isPrimary: true });
  });

  it('locator contact (Επαφές) ⇒ ίδιο αποτέλεσμα με το company (ΜΙΑ διαδρομή)', async () => {
    seedIdentity(SELF, ACCOUNT);
    await attachBankAccountAttestation(ACTOR, CONTACT_OWNER, ACCOUNT, { bytes: PDF, issuedOn: ISSUED_ON });
    expect(attestationOfAccount()).toBeDefined();
  });

  it('ίχνος αρχείου «upload» + γραμμή Ιστορικού στην επαφή-κάτοχο ΧΩΡΙΣ IBAN', async () => {
    seedIdentity(SELF, ACCOUNT);
    const { attestation } = await attachBankAccountAttestation(ACTOR, COMPANY_OWNER, ACCOUNT, { bytes: PDF, issuedOn: ISSUED_ON });

    expect(recordFileAudit).toHaveBeenCalledTimes(1);
    expect(recordFileAudit).toHaveBeenCalledWith(expect.objectContaining({ fileId: attestation.fileId, action: 'upload', companyId: COMPANY }));
    expect(recordChange).toHaveBeenCalledTimes(1);
    const entry = recordChange.mock.calls[0][0] as { entityType: string; entityId: string; action: string; changes: unknown[] };
    expect(entry).toMatchObject({ entityType: 'contact', entityId: SELF, action: 'updated' });
    expect(JSON.stringify(entry.changes)).not.toContain(IBAN);
  });

  it('παλιά βεβαίωση τράπεζας με παλιότερη των 12 μηνών ημερομηνία γίνεται δεκτή (δείχνεται «παλιά», δεν αρνείται)', async () => {
    seedIdentity(SELF, ACCOUNT);
    await expect(attachBankAccountAttestation(ACTOR, COMPANY_OWNER, ACCOUNT, { bytes: PDF, issuedOn: '2020-01-01' })).resolves.toBeDefined();
  });
});

describe('attachBankAccountAttestation — η ανάγνωση IBAN + δικαιούχου (ADR-963 §4.10 Βήμα 3)', () => {
  it('διαβάζει τα ΑΠΟΘΗΚΕΥΜΕΝΑ bytes απέναντι στον IBAN του λογαριασμού + holderName + όνομα της επαφής-κατόχου', async () => {
    seedIdentity(SELF, ACCOUNT);
    fake.seed(COLLECTIONS.CONTACTS, SELF, { companyId: COMPANY, type: 'company', companyName: 'Δοκιμή Κατασκευαστική' });
    await attachBankAccountAttestation(ACTOR, COMPANY_OWNER, ACCOUNT, { bytes: PDF, issuedOn: ISSUED_ON });

    expect(readBankAttestation).toHaveBeenCalledTimes(1);
    const [bytes, signature, expected] = readBankAttestation.mock.calls[0] as [Uint8Array, { id: string }, unknown];
    expect(bytes).toBe(PDF);
    expect(signature.id).toBe('pdf');
    expect(expected).toEqual({ iban: IBAN, holderNames: ['ΔΟΚΙΜΗ Α.Ε.', 'Δοκιμή Κατασκευαστική'] });
    // Μετά την αποθήκευση (η υπογραφή περιεχομένου βγαίνει από εκεί), πριν τη συναλλαγή.
    expect(calls.indexOf('create')).toBeLessThan(calls.indexOf('read'));
  });

  it('το αποτέλεσμα της ανάγνωσης γράφεται ΑΥΤΟΥΣΙΟ στη βεβαίωση — και η κατάσταση μένει «attested», ΠΟΤΕ confirmed', async () => {
    seedIdentity(SELF, ACCOUNT);
    readBankAttestation.mockResolvedValueOnce({ ibanReading: 'match', holderReading: 'mismatch' });
    const { attestation } = await attachBankAccountAttestation(ACTOR, COMPANY_OWNER, ACCOUNT, { bytes: PDF, issuedOn: ISSUED_ON });

    expect(attestation).toMatchObject({ ibanReading: 'match', holderReading: 'mismatch' });
    expect(attestationOfAccount()).toMatchObject({ ibanReading: 'match', holderReading: 'mismatch' });
    expect(verificationStateOf(verificationOf(fake.getData(IDENTITIES(SELF), ACCOUNT)))).toBe('attested');
  });

  it('επαφή χωρίς όνομα ⇒ κενό όνομα στη λίστα (η ανάγνωση αγνοεί τα κενά), όχι σφάλμα', async () => {
    seedIdentity(SELF, ACCOUNT, { holderName: null });
    await attachBankAccountAttestation(ACTOR, COMPANY_OWNER, ACCOUNT, { bytes: PNG, issuedOn: ISSUED_ON });
    expect(readBankAttestation.mock.calls[0][2]).toEqual({ iban: IBAN, holderNames: ['', ''] });
  });

  it('σφάλμα ΜΕΤΑ την αποθήκευση (ανάγνωση) ⇒ ξεκλείδωμα + διαγραφή bytes, καμία εγγραφή, το σφάλμα προχωρά (μετάλλαξη: ανάγνωση έξω από το try)', async () => {
    seedIdentity(SELF, ACCOUNT);
    readBankAttestation.mockImplementationOnce(async () => { calls.push('read'); throw new Error('reader exploded'); });
    await expect(attachBankAccountAttestation(ACTOR, COMPANY_OWNER, ACCOUNT, { bytes: PDF, issuedOn: ISSUED_ON }))
      .rejects.toThrow('reader exploded');
    expect(calls).toEqual(['create', 'hold-on', 'read', 'hold-off', 'bucket-delete']);
    expect(filesOf()).toHaveLength(0);
    expect(attestationOfAccount()).toBeUndefined();
    expect(recordFileAudit).not.toHaveBeenCalled();
    expect(recordChange).not.toHaveBeenCalled();
  });
});

describe('attachBankAccountAttestation — αντικατάσταση', () => {
  it('η προηγούμενη ΑΡΧΕΙΟΘΕΤΕΙΤΑΙ (ποτέ διαγραφή, η διατήρηση μένει) και ο δείκτης δείχνει τη νέα', async () => {
    seedAttestation('file_old');
    const { attestation } = await attachBankAccountAttestation(ACTOR, COMPANY_OWNER, ACCOUNT, { bytes: PDF, issuedOn: ISSUED_ON });

    expect(attestation.fileId).not.toBe('file_old');
    expect(fake.getData(COLLECTIONS.FILES, 'file_old')).toMatchObject({ lifecycleState: 'archived', archivedBy: 'uid_admin', preservedFor: [ACCOUNT] });
    expect(fake.getData(COLLECTIONS.FILES, attestation.fileId)).toMatchObject({ preservedFor: [ACCOUNT], status: 'ready' });
    expect(fake.getData(COLLECTIONS.FILES, attestation.fileId)?.lifecycleState).not.toBe('archived');
    expect(attestationOfAccount()?.fileId).toBe(attestation.fileId);
    expect(bucketDelete).not.toHaveBeenCalled();
  });

  it('ίχνη: «upload» για τη νέα ΚΑΙ «archive» για την παλιά', async () => {
    seedAttestation('file_old');
    const { attestation } = await attachBankAccountAttestation(ACTOR, COMPANY_OWNER, ACCOUNT, { bytes: PDF, issuedOn: ISSUED_ON });
    const actions = recordFileAudit.mock.calls.map((c) => [(c[0] as { fileId: string }).fileId, (c[0] as { action: string }).action]);
    expect(actions).toEqual([[attestation.fileId, 'upload'], ['file_old', 'archive']]);
  });

  it('η προηγούμενη ήδη αρχειοθετημένη ⇒ δεν ξαναγράφεται και ΔΕΝ υπάρχει ίχνος «archive»', async () => {
    seedAttestation('file_old', { lifecycleState: 'archived', archivedBy: 'uid_first' });
    await attachBankAccountAttestation(ACTOR, COMPANY_OWNER, ACCOUNT, { bytes: PDF, issuedOn: ISSUED_ON });
    expect(fake.getData(COLLECTIONS.FILES, 'file_old')?.archivedBy).toBe('uid_first');
    expect(recordFileAudit.mock.calls.map((c) => (c[0] as { action: string }).action)).toEqual(['upload']);
  });
});

describe('attachBankAccountAttestation — η συναλλαγή αρνείται ⇒ τα bytes φεύγουν', () => {
  it('ο λογαριασμός εξαφανίζεται ΜΕΤΑ τον έλεγχο ύπαρξης ⇒ ξεκλείδωμα + διαγραφή bytes, καμία εγγραφή αρχείου, το σφάλμα προχωρά', async () => {
    seedIdentity(SELF, ACCOUNT);
    onCreateObject = () => { fake.reset(); seedWorkspace(); };
    await expect(attachBankAccountAttestation(ACTOR, COMPANY_OWNER, ACCOUNT, { bytes: PDF, issuedOn: ISSUED_ON }))
      .rejects.toMatchObject({ name: 'BankAccountNotFoundError' });
    expect(calls).toEqual(['create', 'hold-on', 'read', 'hold-off', 'bucket-delete']);
    expect(filesOf()).toHaveLength(0);
    expect(recordFileAudit).not.toHaveBeenCalled();
    expect(recordChange).not.toHaveBeenCalled();
  });
});

describe('withdrawBankAccountAttestation', () => {
  it('αφαιρεί τον δείκτη, αρχειοθετεί το αρχείο (τεκμήριο — μένει διατηρημένο), ίχνη + Ιστορικό', async () => {
    seedAttestation('file_cur');
    await expect(withdrawBankAccountAttestation(ACTOR, COMPANY_OWNER, ACCOUNT)).resolves.toEqual({ accountId: ACCOUNT, withdrawn: true });

    expect(attestationOfAccount()).toBeUndefined();
    expect(verificationStateOf(verificationOf(fake.getData(IDENTITIES(SELF), ACCOUNT)))).toBe('unverified');
    expect(fake.getData(COLLECTIONS.FILES, 'file_cur')).toMatchObject({ lifecycleState: 'archived', preservedFor: [ACCOUNT] });
    expect(bucketDelete).not.toHaveBeenCalled();
    expect(recordFileAudit).toHaveBeenCalledWith(expect.objectContaining({ fileId: 'file_cur', action: 'archive' }));
    expect(recordChange).toHaveBeenCalledTimes(1);
  });

  it('ιδεμπότητη: χωρίς βεβαίωση ⇒ withdrawn:false, ΚΑΜΙΑ εγγραφή/ίχνος', async () => {
    seedIdentity(SELF, ACCOUNT);
    fake.clearWriteLog();
    await expect(withdrawBankAccountAttestation(ACTOR, COMPANY_OWNER, ACCOUNT)).resolves.toEqual({ accountId: ACCOUNT, withdrawn: false });
    expect(fake.writeLog()).toHaveLength(0);
    expect(recordFileAudit).not.toHaveBeenCalled();
    expect(recordChange).not.toHaveBeenCalled();
  });

  it('δεύτερη απόσυρση ⇒ withdrawn:false και ένα μόνο ίχνος συνολικά', async () => {
    seedAttestation('file_cur');
    await withdrawBankAccountAttestation(ACTOR, COMPANY_OWNER, ACCOUNT);
    await expect(withdrawBankAccountAttestation(ACTOR, COMPANY_OWNER, ACCOUNT)).resolves.toMatchObject({ withdrawn: false });
    expect(recordChange).toHaveBeenCalledTimes(1);
  });

  it('ξένη επαφή ⇒ 404, ο δείκτης της ξένης ΜΕΝΕΙ', async () => {
    seedAttestation('file_cur');
    seedIdentity(FOREIGN_CONTACT, ACCOUNT, { verification: { attestation: { fileId: 'file_x', sha256: 'b', issuedOn: ISSUED_ON, uploadedAt: 't', uploadedBy: 'u' } } });
    await expect(withdrawBankAccountAttestation(ACTOR, { kind: 'contact', contactId: FOREIGN_CONTACT }, ACCOUNT)).rejects.toMatchObject({ httpStatus: 404 });
    expect(attestationOfAccount(FOREIGN_CONTACT)).toBeDefined();
  });

  it('ανύπαρκτος λογαριασμός ⇒ 404', async () => {
    await expect(withdrawBankAccountAttestation(ACTOR, COMPANY_OWNER, 'bacc_missing')).rejects.toMatchObject({ name: 'BankAccountNotFoundError' });
  });
});

describe('bankAccountAttestationUrl — ίχνος πρόσβασης, ουδέτερο όνομα, ποτέ ξένο αρχείο', () => {
  it('χωρίς βεβαίωση ⇒ NOT_FOUND, δεν υπογράφεται τίποτα, κανένα ίχνος', async () => {
    seedIdentity(SELF, ACCOUNT);
    await expect(bankAccountAttestationUrl(ACTOR, COMPANY_OWNER, ACCOUNT)).resolves.toEqual({ error: 'NOT_FOUND' });
    expect(signedUrlOfFileRecord).not.toHaveBeenCalled();
    expect(recordChange).not.toHaveBeenCalled();
  });

  it('επιτυχία: URL + ουδέτερο όνομα λήψης + ίχνος `document_accessed` στην επαφή-κάτοχο, ΧΩΡΙΣ IBAN', async () => {
    seedAttestation('file_cur');
    await expect(bankAccountAttestationUrl(ACTOR, COMPANY_OWNER, ACCOUNT)).resolves.toEqual({ url: 'https://signed.example/att' });

    expect(signedUrlOfFileRecord).toHaveBeenCalledWith(expect.anything(), { downloadFileName: `bank-attestation-${ISSUED_ON}.pdf` });
    expect(recordChange).toHaveBeenCalledTimes(1);
    const entry = recordChange.mock.calls[0][0] as { entityType: string; entityId: string; action: string; performedBy: string; changes: Array<{ newValue: unknown }> };
    expect(entry).toMatchObject({ entityType: 'contact', entityId: SELF, action: 'document_accessed', performedBy: 'uid_admin' });
    expect(entry.changes[0].newValue).toBe('file_cur');
    expect(JSON.stringify(entry)).not.toContain(IBAN);
  });

  it('αποτυχία γραφής ίχνους ⇒ ΚΑΝΕΝΑΣ σύνδεσμος (η υπόσχεση επιστρέφει σφάλμα, ποτέ URL) — μετάλλαξη: ίχνος fire-and-forget', async () => {
    seedAttestation('file_cur');
    recordChange.mockRejectedValueOnce(new Error('audit down'));
    await expect(bankAccountAttestationUrl(ACTOR, COMPANY_OWNER, ACCOUNT)).rejects.toThrow('audit down');
    // Ο σύνδεσμος ΔΕΝ υπογράφηκε καν — δεν υπάρχει ούτε στιγμιαία χωρίς ίχνος (μετάλλαξη: υπογραφή πριν το ίχνος).
    expect(signedUrlOfFileRecord).not.toHaveBeenCalled();
  });

  it('το ίχνος έχει γραφτεί ΜΕΧΡΙ να επιστραφεί ο σύνδεσμος (μετάλλαξη: επιστροφή πριν το await του ίχνους)', async () => {
    seedAttestation('file_cur');
    let resolveAudit: () => void = () => undefined;
    recordChange.mockImplementationOnce(() => new Promise<void>((resolve) => { resolveAudit = resolve; }));
    let done = false;
    const pending = bankAccountAttestationUrl(ACTOR, COMPANY_OWNER, ACCOUNT).then((r) => { done = true; return r; });
    for (let i = 0; i < 20; i += 1) await Promise.resolve();
    await new Promise((resolve) => setImmediate(resolve));
    expect(recordChange).toHaveBeenCalledTimes(1);
    expect(signedUrlOfFileRecord).not.toHaveBeenCalled();
    expect(done).toBe(false);
    resolveAudit();
    await expect(pending).resolves.toEqual({ url: 'https://signed.example/att' });
  });

  it('η υπογραφή απέτυχε (UNAVAILABLE) ⇒ επιστρέφεται το σφάλμα· το ΑΙΤΗΜΑ πρόσβασης έχει ήδη καταγραφεί (Data Access logs)', async () => {
    seedAttestation('file_cur');
    signed = { error: 'UNAVAILABLE' };
    await expect(bankAccountAttestationUrl(ACTOR, COMPANY_OWNER, ACCOUNT)).resolves.toEqual({ error: 'UNAVAILABLE' });
    expect(recordChange).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['ξένου χώρου', { companyId: OTHER_COMPANY }],
    ['άλλου λογαριασμού', { entityId: 'bacc_other' }],
    ['άλλου τύπου οντότητας', { entityType: 'contact' }],
  ])('ο δείκτης δείχνει αρχείο %s ⇒ NOT_FOUND (ποτέ εμπιστοσύνη στον δείκτη), καμία υπογραφή/ίχνος', async (_label, overrides) => {
    seedAttestation('file_cur', overrides);
    await expect(bankAccountAttestationUrl(ACTOR, COMPANY_OWNER, ACCOUNT)).resolves.toEqual({ error: 'NOT_FOUND' });
    expect(signedUrlOfFileRecord).not.toHaveBeenCalled();
    expect(recordChange).not.toHaveBeenCalled();
  });

  it('ο δείκτης δείχνει ανύπαρκτο αρχείο ⇒ NOT_FOUND', async () => {
    seedIdentity(SELF, ACCOUNT, { verification: { attestation: { fileId: 'file_gone', sha256: 'a', issuedOn: ISSUED_ON, uploadedAt: 't', uploadedBy: 'u' } } });
    await expect(bankAccountAttestationUrl(ACTOR, COMPANY_OWNER, ACCOUNT)).resolves.toEqual({ error: 'NOT_FOUND' });
    expect(signedUrlOfFileRecord).not.toHaveBeenCalled();
  });

  it('locator ΞΕΝΗΣ επαφής ⇒ 404 owner-not-found (ποτέ σύνδεσμος στο αρχείο ξένου χώρου), καμία υπογραφή/ίχνος', async () => {
    seedIdentity(FOREIGN_CONTACT, ACCOUNT, { verification: { attestation: { fileId: 'file_f', sha256: 'a', issuedOn: ISSUED_ON, uploadedAt: 't', uploadedBy: 'u' } } });
    fake.seed(COLLECTIONS.FILES, 'file_f', { companyId: OTHER_COMPANY, entityType: 'bank_account', entityId: ACCOUNT, storagePath: 'x.pdf' });
    await expect(bankAccountAttestationUrl(ACTOR, { kind: 'contact', contactId: FOREIGN_CONTACT }, ACCOUNT))
      .rejects.toMatchObject({ name: 'BankAccountOwnerNotFoundError', httpStatus: 404 });
    expect(signedUrlOfFileRecord).not.toHaveBeenCalled();
    expect(recordChange).not.toHaveBeenCalled();
  });

  it('αρχειοθετημένος λογαριασμός ⇒ 404', async () => {
    seedAttestation('file_cur');
    fake.seed(IDENTITIES(SELF), ACCOUNT, { ...fake.getData(IDENTITIES(SELF), ACCOUNT), archivedAt: '2026-12-01T00:00:00.000Z', archivedBy: 'u' });
    await expect(bankAccountAttestationUrl(ACTOR, COMPANY_OWNER, ACCOUNT)).rejects.toMatchObject({ httpStatus: 404 });
  });
});
