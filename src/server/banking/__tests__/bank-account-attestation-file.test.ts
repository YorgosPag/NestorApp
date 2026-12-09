/**
 * @jest-environment node
 *
 * ADR-963 §4.10 — τα ΒYTES της βεβαίωσης τράπεζας: κρίση · αποθήκευση · κλείδωμα · αρχειοθέτηση · εκκαθάριση.
 *
 * Πάνω στο verified fake Firestore. Πλαστά είναι ΜΟΝΟ τα όρια προς τον κάδο (createObjectOnce · fileStorageBucket ·
 * temporaryHold · purgeFileRecord) — κάθε κλήση καταγράφεται σε ΕΝΑ ημερολόγιο ώστε να ελεγχθεί η ΣΕΙΡΑ (το συμβόλαιο).
 * Κάθε test δηλώνει τη μετάλλαξη που πιάνει. Συνθετικά στοιχεία.
 */

jest.mock('server-only', () => ({}));

import { FakeFirestore } from '@/test-utils/fake-firestore/fake-firestore';

const fake = new FakeFirestore();
/** Το ΕΝΑ ημερολόγιο κλήσεων προς τον κάδο/υπηρεσίες — η σειρά είναι το συμβόλαιο. */
const calls: string[] = [];
let createOutcome: { kind: string } = { kind: 'created' };
let preserveError: Error | null = null;
let holdError: Error | null = null;
let deleteError: Error | null = null;
let purgeResult: { success: boolean } = { success: true };
let preservedAtReconcile: unknown[] = [];

const createObjectOnce = jest.fn();
const setTemporaryHold = jest.fn();
const bucketDelete = jest.fn();
const purgeFileRecord = jest.fn();
const recordFileAudit = jest.fn();
const loggerError = jest.fn();
const loggerWarn = jest.fn();

const BUCKET = { name: 'eu-bucket', file: (path: string) => ({ delete: (opts: unknown) => bucketDelete(path, opts) }) };

jest.mock('@/lib/telemetry', () => ({ createModuleLogger: () => ({ info: jest.fn(), warn: (...a: unknown[]) => loggerWarn(...a), error: (...a: unknown[]) => loggerError(...a) }) }));
jest.mock('@/server/files/file-record-bucket', () => ({ fileStorageBucket: () => BUCKET, fileRecordBucket: () => BUCKET }));
jest.mock('@/server/storage/create-object-once.server', () => ({
  createObjectOnce: (...args: unknown[]) => createObjectOnce(...args),
}));
jest.mock('@/services/file-record/file-hold.service', () => ({
  setTemporaryHold: (...args: unknown[]) => setTemporaryHold(...args),
}));
jest.mock('@/services/file-record/file-purge-helpers', () => ({
  purgeFileRecord: (...args: unknown[]) => purgeFileRecord(...args),
}));
jest.mock('@/services/file-audit-admin.service', () => ({ recordFileAudit: (...args: unknown[]) => recordFileAudit(...args) }));
jest.mock('@/services/file-record/file-preservation.service', () => {
  const actual = jest.requireActual<typeof import('@/services/file-record/file-preservation.service')>('@/services/file-record/file-preservation.service');
  return {
    ...actual,
    preserveObjectBytes: async (subject: unknown) => {
      calls.push('preserve');
      if (preserveError !== null) throw preserveError;
      return subject;
    },
    reconcilePreservedBytes: async (ref: { get: () => Promise<{ data: () => Record<string, unknown> | undefined }> }) => {
      calls.push('reconcile');
      preservedAtReconcile.push((await ref.get()).data()?.preservedFor);
    },
  };
});

import { FILE_TYPE_CONFIG } from '@/config/file-upload-config';
import { COLLECTIONS } from '@/config/firestore-collections';
import { storagePathCustody } from '@/lib/storage/storage-path-custody';
import {
  archiveAttestationRecord, createAttestationRecord, discardAttestationBytes, judgeAttestationBytes,
  purgeAccountAttestations, recordAttestationFileAudit, storeAttestationBytes,
  type AttestationFileOwner,
} from '../bank-account-attestation-file.server';

const COMPANY = 'comp_test';
const ACCOUNT = 'bacc_test1';
const OWNER: AttestationFileOwner = { companyId: COMPANY, accountId: ACCOUNT, uploadedBy: 'uid_admin' };

const ascii = (text: string): number[] => Array.from(text, (c) => c.charCodeAt(0));
const PDF = new Uint8Array([...ascii('%PDF-1.7\n'), 1, 2, 3]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16]);
const EXE = new Uint8Array([...ascii('MZ'), 0x90, 0, 3, 0, 0, 0, 4, 0]);
const HTML = new Uint8Array(ascii('<!DOCTYPE html><html><body>login</body></html>'));
const GIF = new Uint8Array(ascii('GIF89a....'));

beforeEach(() => {
  fake.reset();
  calls.length = 0;
  preservedAtReconcile = [];
  createOutcome = { kind: 'created' };
  preserveError = null;
  holdError = null;
  deleteError = null;
  purgeResult = { success: true };
  jest.clearAllMocks();
  createObjectOnce.mockImplementation(async () => { calls.push('create'); return createOutcome; });
  setTemporaryHold.mockImplementation(async (_b: unknown, _p: unknown, hold: boolean) => {
    calls.push(hold ? 'hold-on' : 'hold-off');
    if (holdError !== null) throw holdError;
  });
  bucketDelete.mockImplementation(async () => {
    calls.push('bucket-delete');
    if (deleteError !== null) throw deleteError;
  });
  purgeFileRecord.mockImplementation(async () => { calls.push('purge'); return purgeResult; });
  recordFileAudit.mockResolvedValue(undefined);
});

describe('judgeAttestationBytes — κρίση στα bytes, ποτέ στη δήλωση', () => {
  it('άδεια bytes ⇒ empty (μετάλλαξη: αφαίρεση του ελέγχου μήκους 0 ⇒ πέφτει σε unsupported-type)', () => {
    expect(() => judgeAttestationBytes(new Uint8Array(0))).toThrow(expect.objectContaining({ name: 'AttestationFileRejectedError', defect: 'empty' }));
  });

  it('πάνω από το όριο του FILE_TYPE_CONFIG ⇒ too-large, ΠΡΙΝ το sniff (μετάλλαξη: `>=` ή σκληρό όριο)', () => {
    const max = FILE_TYPE_CONFIG['bank-attestation'].maxSize;
    const over = new Uint8Array(max + 1);
    over.set(PDF);
    expect(() => judgeAttestationBytes(over)).toThrow(expect.objectContaining({ defect: 'too-large' }));
  });

  it('ακριβώς στο όριο ⇒ δεκτό (μετάλλαξη: `>=`)', () => {
    const exact = new Uint8Array(FILE_TYPE_CONFIG['bank-attestation'].maxSize);
    exact.set(PDF);
    expect(judgeAttestationBytes(exact).id).toBe('pdf');
  });

  it('εκτελέσιμο (κεφαλίδα MZ) ⇒ unsupported-type — ανεξάρτητα από οποιοδήποτε όνομα «.pdf»', () => {
    expect(() => judgeAttestationBytes(EXE)).toThrow(expect.objectContaining({ defect: 'unsupported-type' }));
  });

  it('σελίδα HTML (σελίδα σύνδεσης με 200) ⇒ unsupported-type (μετάλλαξη: το `html` περνά ως έγκυρο sniff)', () => {
    expect(() => judgeAttestationBytes(HTML)).toThrow(expect.objectContaining({ defect: 'unsupported-type' }));
  });

  it('GIF (αναγνωρίσιμος τύπος εκτός BANK_ATTESTATION_SIGNATURES) ⇒ unsupported-type (μετάλλαξη: δεκτός κάθε γνωστός τύπος)', () => {
    expect(() => judgeAttestationBytes(GIF)).toThrow(expect.objectContaining({ defect: 'unsupported-type' }));
  });

  it('άγνωστα bytes ⇒ unsupported-type', () => {
    expect(() => judgeAttestationBytes(new Uint8Array([1, 2, 3, 4]))).toThrow(expect.objectContaining({ defect: 'unsupported-type' }));
  });

  it.each([
    ['PDF', PDF, 'pdf', 'application/pdf'],
    ['PNG', PNG, 'png', 'image/png'],
    ['JPEG', JPEG, 'jpg', 'image/jpeg'],
  ])('%s ⇒ δεκτό με τη σωστή οικογένεια', (_name, bytes, ext, contentType) => {
    expect(judgeAttestationBytes(bytes)).toMatchObject({ ext, contentType });
  });
});

describe('storeAttestationBytes — κρίση → αποθήκευση μία φορά → κλείδωμα', () => {
  it('η σειρά είναι create ⇒ preserve (μετάλλαξη: κλείδωμα πριν την αποθήκευση / καθόλου κλείδωμα)', async () => {
    await storeAttestationBytes(OWNER, PDF);
    expect(calls).toEqual(['create', 'preserve']);
  });

  it('απορριπτέα bytes ⇒ ΚΑΜΙΑ επαφή με τον κάδο (μετάλλαξη: αποθήκευση πριν την κρίση)', async () => {
    await expect(storeAttestationBytes(OWNER, EXE)).rejects.toMatchObject({ defect: 'unsupported-type' });
    expect(calls).toEqual([]);
    expect(createObjectOnce).not.toHaveBeenCalled();
  });

  it('το κλειδί αποθήκευσης κουβαλά μόνο ids, ουδέτερο όνομα, και είναι server-only (μετάλλαξη: όνομα/IBAN στο κλειδί ⇒ σερβίρεται από γενική πόρτα)', async () => {
    const stored = await storeAttestationBytes(OWNER, PDF);
    const path = stored.built.storagePath;
    expect(path).toContain(`/entities/bank_account/${ACCOUNT}/`);
    expect(path).toContain(stored.fileId);
    expect(path).toMatch(/\.pdf$/);
    expect(storagePathCustody(path).kind).toBe('server-only');
    expect(createObjectOnce).toHaveBeenCalledWith(BUCKET, path, PDF, 'application/pdf');
  });

  it('ουδέτερο αρχικό όνομα με κατάληξη ΑΠΟ ΤΑ BYTES (μετάλλαξη: όνομα του ανθρώπου · κατάληξη από δήλωση)', async () => {
    const stored = await storeAttestationBytes(OWNER, JPEG);
    expect(stored.built.recordBase).toMatchObject({ originalFilename: 'bank-attestation.jpg', contentType: 'image/jpeg', ext: 'jpg' });
  });

  it('επιστρέφει sha256 των bytes και το μέγεθος (μετάλλαξη: hash άλλων δεδομένων)', async () => {
    const stored = await storeAttestationBytes(OWNER, PDF);
    const { createHash } = await import('crypto');
    expect(stored.sha256).toBe(createHash('sha256').update(PDF).digest('hex'));
    expect(stored.sizeBytes).toBe(PDF.length);
  });

  it('δύο ανεβάσματα ⇒ δύο ΔΙΑΦΟΡΕΤΙΚΑ κλειδιά (μετάλλαξη: ντετερμινιστικό fileId ⇒ υιοθέτηση ξένων bytes)', async () => {
    const a = await storeAttestationBytes(OWNER, PDF);
    const b = await storeAttestationBytes(OWNER, PDF);
    expect(a.fileId).not.toBe(b.fileId);
    expect(a.built.storagePath).not.toBe(b.built.storagePath);
  });

  it('κλείδωμα απέτυχε ⇒ τα bytes σβήνονται (ξεκλείδωμα + διαγραφή) και το ΙΔΙΟ σφάλμα ξαναπετιέται', async () => {
    const failure = new Error('hold refused');
    preserveError = failure;
    await expect(storeAttestationBytes(OWNER, PDF)).rejects.toBe(failure);
    expect(calls).toEqual(['create', 'preserve', 'hold-off', 'bucket-delete']);
    expect(bucketDelete).toHaveBeenCalledWith(expect.stringContaining(`/entities/bank_account/${ACCOUNT}/`), { ignoreNotFound: true });
  });

  it('κλείδωμα απέτυχε ΚΑΙ η εκκαθάριση απέτυχε ⇒ το αρχικό σφάλμα προηγείται (μετάλλαξη: το σφάλμα εκκαθάρισης το καλύπτει)', async () => {
    const failure = new Error('hold refused');
    preserveError = failure;
    deleteError = new Error('delete refused');
    await expect(storeAttestationBytes(OWNER, PDF)).rejects.toBe(failure);
  });

  it('το κλειδί ήδη κατειλημμένο ⇒ σφάλμα, ΚΑΜΙΑ υιοθέτηση/κλείδωμα ξένων bytes και κανένα delete (μετάλλαξη: πέρασμα στο κλείδωμα)', async () => {
    createOutcome = { kind: 'exists' };
    await expect(storeAttestationBytes(OWNER, PDF)).rejects.toThrow(/already occupied/);
    expect(calls).toEqual(['create']);
    expect(bucketDelete).not.toHaveBeenCalled();
  });
});

describe('discardAttestationBytes — καλύτερη προσπάθεια, ΠΟΤΕ δεν πετά', () => {
  async function stored() { return storeAttestationBytes(OWNER, PDF); }

  it('ξεκλείδωμα ΠΡΙΝ τη διαγραφή (μετάλλαξη: διαγραφή πάνω σε κλειδωμένο αντικείμενο αποτυγχάνει)', async () => {
    const s = await stored();
    calls.length = 0;
    await discardAttestationBytes(s);
    expect(calls).toEqual(['hold-off', 'bucket-delete']);
  });

  it('αποτυχία ξεκλειδώματος ⇒ δεν πετά, καταγράφει σφάλμα χωρίς IBAN, και δεν επιχειρεί διαγραφή', async () => {
    const s = await stored();
    calls.length = 0;
    holdError = new Error('boom');
    await expect(discardAttestationBytes(s)).resolves.toBeUndefined();
    expect(calls).toEqual(['hold-off']);
    expect(loggerError).toHaveBeenCalledWith('Rejected attestation bytes were not removed', { fileId: s.fileId, error: 'boom' });
  });

  it('αποτυχία διαγραφής ⇒ δεν πετά', async () => {
    const s = await stored();
    deleteError = new Error('gone wrong');
    await expect(discardAttestationBytes(s)).resolves.toBeUndefined();
    expect(loggerError).toHaveBeenCalled();
  });
});

describe('createAttestationRecord — η εγγραφή γεννιέται ready ΜΕ τη διατήρηση', () => {
  it('ready + preservedFor [id λογαριασμού] + hash + μέγεθος + χωρίς downloadUrl (μετάλλαξη: λείπει η διατήρηση / URL προς τον proxy)', async () => {
    const s = await storeAttestationBytes(OWNER, PDF);
    await fake.runTransaction(async (tx) => { createAttestationRecord(fake as never, tx as never, s, ACCOUNT); });
    const doc = fake.getData(COLLECTIONS.FILES, s.fileId);
    expect(doc).toMatchObject({
      companyId: COMPANY, entityType: 'bank_account', entityId: ACCOUNT, purpose: 'bank-attestation',
      status: 'ready', preservedFor: [ACCOUNT], hash: s.sha256, sizeBytes: PDF.length, storagePath: s.built.storagePath,
    });
    expect(doc).not.toHaveProperty('downloadUrl');
  });
});

describe('archiveAttestationRecord', () => {
  const REF_ID = 'file_att1';

  async function run(current: Record<string, unknown> | undefined): Promise<boolean> {
    return fake.runTransaction(async (tx) => {
      const ref = fake.collection(COLLECTIONS.FILES).doc(REF_ID);
      return archiveAttestationRecord(tx as never, ref as never, current, 'uid_admin');
    });
  }

  it('ενεργή ⇒ true + lifecycleState archived + archivedBy· η διατήρηση ΜΕΝΕΙ (μετάλλαξη: αφαίρεση του preservedFor)', async () => {
    fake.seed(COLLECTIONS.FILES, REF_ID, { lifecycleState: 'active', preservedFor: [ACCOUNT] });
    expect(await run(fake.getData(COLLECTIONS.FILES, REF_ID))).toBe(true);
    expect(fake.getData(COLLECTIONS.FILES, REF_ID)).toMatchObject({ lifecycleState: 'archived', archivedBy: 'uid_admin', preservedFor: [ACCOUNT] });
  });

  it('ήδη αρχειοθετημένη ⇒ false και ΚΑΜΙΑ εγγραφή (ιδεμπότητο)', async () => {
    fake.seed(COLLECTIONS.FILES, REF_ID, { lifecycleState: 'archived', archivedBy: 'uid_first' });
    fake.clearWriteLog();
    expect(await run(fake.getData(COLLECTIONS.FILES, REF_ID))).toBe(false);
    expect(fake.writeLog()).toHaveLength(0);
    expect(fake.getData(COLLECTIONS.FILES, REF_ID)?.archivedBy).toBe('uid_first');
  });

  it('απόν έγγραφο ⇒ false, καμία εγγραφή', async () => {
    expect(await run(undefined)).toBe(false);
    expect(fake.writeLog()).toHaveLength(0);
  });
});

describe('recordAttestationFileAudit — αποτυχία δεν ακυρώνει την πράξη', () => {
  it('γράφει ίχνος με purpose + accountId, ΧΩΡΙΣ IBAN', async () => {
    await recordAttestationFileAudit('file_1', 'upload', OWNER);
    expect(recordFileAudit).toHaveBeenCalledWith({
      fileId: 'file_1', action: 'upload', performedBy: 'uid_admin', companyId: COMPANY,
      metadata: { purpose: 'bank-attestation', accountId: ACCOUNT },
    });
  });

  it('το ίχνος πετά ⇒ η συνάρτηση δεν πετά (μετάλλαξη: αφαίρεση try/catch)', async () => {
    recordFileAudit.mockRejectedValueOnce(new Error('audit down'));
    await expect(recordAttestationFileAudit('file_1', 'archive', OWNER)).resolves.toBeUndefined();
    expect(loggerWarn).toHaveBeenCalled();
  });
});

describe('purgeAccountAttestations — απελευθέρωση → συμφιλίωση bytes → εκκαθάριση, ποτέ δεν πετά', () => {
  function seedFile(id: string, overrides: Record<string, unknown> = {}): void {
    fake.seed(COLLECTIONS.FILES, id, {
      companyId: COMPANY, entityType: 'bank_account', entityId: ACCOUNT, purpose: 'bank-attestation', isDeleted: false,
      lifecycleState: 'archived', preservedFor: [ACCOUNT], storagePath: `companies/${COMPANY}/entities/bank_account/${ACCOUNT}/${id}.pdf`,
      ...overrides,
    });
  }

  it('σειρά: release (βάση) → reconcile (bytes) → purge — και το reconcile βλέπει ΗΔΗ άδεια διατήρηση (μετάλλαξη: purge πριν την απελευθέρωση ⇒ πάγια κλειδωμένα bytes)', async () => {
    seedFile('file_a');
    await purgeAccountAttestations(fake as never, COMPANY, ACCOUNT, 'uid_admin');
    expect(calls).toEqual(['reconcile', 'purge']);
    expect(preservedAtReconcile).toEqual([[]]);
    expect(purgeFileRecord).toHaveBeenCalledWith(expect.objectContaining({
      fileId: 'file_a', custody: 'company', performedBy: 'uid_admin', purgeReason: 'user_discard',
      storagePath: expect.stringContaining('file_a.pdf'),
    }));
  });

  it('εκκαθαρίζει ΚΑΙ αρχειοθετημένες ΚΑΙ όσες μπήκαν στον κάδο (μετάλλαξη: φίλτρο isDeleted == false)', async () => {
    seedFile('file_current', { lifecycleState: 'active' });
    seedFile('file_archived');
    seedFile('file_trashed', { isDeleted: true });
    await purgeAccountAttestations(fake as never, COMPANY, ACCOUNT, 'uid_admin');
    const purged = purgeFileRecord.mock.calls.map((c) => (c[0] as { fileId: string }).fileId).sort();
    expect(purged).toEqual(['file_archived', 'file_current', 'file_trashed']);
  });

  it('ΜΟΝΟ του λογαριασμού, του χώρου και της βεβαίωσης — ξένος χώρος · άλλος λογαριασμός · άλλο purpose ⇒ άθικτα', async () => {
    seedFile('file_mine');
    seedFile('file_foreign_company', { companyId: 'comp_other' });
    seedFile('file_other_account', { entityId: 'bacc_other' });
    seedFile('file_other_purpose', { purpose: 'invoice' });
    seedFile('file_other_entity', { entityType: 'contact' });
    await purgeAccountAttestations(fake as never, COMPANY, ACCOUNT, 'uid_admin');
    expect(purgeFileRecord).toHaveBeenCalledTimes(1);
    expect(purgeFileRecord.mock.calls[0][0]).toMatchObject({ fileId: 'file_mine' });
    expect(fake.getData(COLLECTIONS.FILES, 'file_other_account')?.preservedFor).toEqual([ACCOUNT]);
    expect(fake.getData(COLLECTIONS.FILES, 'file_foreign_company')?.preservedFor).toEqual([ACCOUNT]);
  });

  it('αφαιρεί ΜΟΝΟ την απόδειξη του λογαριασμού — άλλη απόδειξη στο ίδιο αρχείο μένει', async () => {
    seedFile('file_shared', { preservedFor: [ACCOUNT, 'ownv_other'] });
    await purgeAccountAttestations(fake as never, COMPANY, ACCOUNT, 'uid_admin');
    expect(fake.getData(COLLECTIONS.FILES, 'file_shared')?.preservedFor).toEqual(['ownv_other']);
  });

  it('ήδη purged ⇒ δεν ξαναπετά purge (ιδεμπότητο)', async () => {
    seedFile('file_done', { lifecycleState: 'purged', preservedFor: [] });
    await purgeAccountAttestations(fake as never, COMPANY, ACCOUNT, 'uid_admin');
    expect(purgeFileRecord).not.toHaveBeenCalled();
  });

  it('καμία βεβαίωση ⇒ τίποτα, χωρίς σφάλμα', async () => {
    await expect(purgeAccountAttestations(fake as never, COMPANY, ACCOUNT, 'uid_admin')).resolves.toBeUndefined();
    expect(calls).toEqual([]);
  });

  it('purge ανεπιτυχές ⇒ σφάλμα στο log με fileId, ΧΩΡΙΣ throw, και συνεχίζει στις επόμενες', async () => {
    seedFile('file_a');
    seedFile('file_b');
    purgeResult = { success: false };
    await expect(purgeAccountAttestations(fake as never, COMPANY, ACCOUNT, 'uid_admin')).resolves.toBeUndefined();
    expect(purgeFileRecord).toHaveBeenCalledTimes(2);
    expect(loggerError).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(loggerError.mock.calls)).not.toMatch(/GR\d{2}/);
  });

  it('η βάση δεν απαντά ⇒ δεν πετά (μετάλλαξη: αφαίρεση του try/catch ⇒ ανατροπή διαγραφής που ήδη έγινε)', async () => {
    fake.failReads = true;
    try {
      await expect(purgeAccountAttestations(fake as never, COMPANY, ACCOUNT, 'uid_admin')).resolves.toBeUndefined();
    } finally {
      fake.failReads = false;
    }
    expect(loggerError).toHaveBeenCalledWith('Attestations of a deleted bank account were not purged', expect.objectContaining({ accountId: ACCOUNT }));
  });

  it('δεύτερη εκτέλεση μετά από επιτυχία ⇒ ιδεμπότητη: καμία νέα εγγραφή διατήρησης', async () => {
    seedFile('file_a');
    await purgeAccountAttestations(fake as never, COMPANY, ACCOUNT, 'uid_admin');
    fake.clearWriteLog();
    await purgeAccountAttestations(fake as never, COMPANY, ACCOUNT, 'uid_admin');
    expect(fake.writeLog()).toHaveLength(0);
  });
});
