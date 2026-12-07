/**
 * @jest-environment node
 *
 * @fileoverview **Συμπλήρωση αποτυπώματος περιεχομένου** (ADR-899 §3.7.4) — ανά εγγραφή, ίδιος πυρήνας με τον trigger.
 *
 * Μεταλλάξεις που πρέπει να πιάσει:
 * - Κ1: το dry-run διαβάζει bytes ή γράφει.
 * - Κ2: άγνωστη θέση μαντεύεται · αντικείμενο που λείπει / γενιά που άλλαξε ⇒ γράφεται αποτύπωμα.
 * - Κ3: η εγγραφή γράφεται χωρίς να ξαναρωτηθεί μέσα στην transaction αν δείχνει ακόμη αυτό το αντικείμενο.
 * - Κ4: ίδιο αποτύπωμα ξαναγράφεται.
 */

const mockStatObjects = jest.fn();
jest.mock('@/server/storage/placement-copy', () => ({
  statObjects: (...args: unknown[]) => mockStatObjects(...args),
}));

const mockSha = jest.fn();
jest.mock('@/server/storage/object-sha256.server', () => ({
  sha256OfStoredObject: (...args: unknown[]) => mockSha(...args),
}));

const BUCKET = { name: 'files-bucket' };
const mockBucketOf = jest.fn();
jest.mock('@/server/files/file-record-bucket', () => ({ fileRecordBucket: (record: unknown) => mockBucketOf(record) }));

import type { DocumentReference, Firestore } from 'firebase-admin/firestore';

import { backfillContentSha256 } from '../content-sha256-backfill';

const PATH = 'companies/c1/entities/property/p1/domains/sales/categories/photos/files/file_1.jpg';
const SHA = 'c'.repeat(64);
const RECORD = { storagePath: PATH };
const FILE = { name: PATH, metadata: { generation: '17', size: '3' } };

const txGet = jest.fn();
const txUpdate = jest.fn();
const db = { runTransaction: (fn: (tx: unknown) => Promise<unknown>) => fn({ get: txGet, update: txUpdate }) } as unknown as Firestore;
const REF = { id: 'file_1' } as unknown as DocumentReference;

beforeEach(() => {
  jest.clearAllMocks();
  mockBucketOf.mockReturnValue(BUCKET);
  mockStatObjects.mockResolvedValue([FILE]);
  mockSha.mockResolvedValue({ kind: 'hashed', sha256: SHA, size: 3, generation: '17' });
  txGet.mockResolvedValue({ exists: true, data: () => RECORD });
});

describe('backfillContentSha256', () => {
  it('μετρά τη λιστασμένη γενιά και γράφει το αποτύπωμα', async () => {
    await expect(backfillContentSha256(db, REF, RECORD, false)).resolves.toBe('write');
    expect(mockStatObjects).toHaveBeenCalledWith(BUCKET, [PATH]);
    expect(mockSha).toHaveBeenCalledWith(FILE);
    expect(txUpdate).toHaveBeenCalledWith(REF, { contentSha256: SHA });
  });

  it('🔴 Κ1 dry-run ⇒ ΚΑΜΙΑ ανάγνωση bytes, καμία γραφή', async () => {
    await expect(backfillContentSha256(db, REF, RECORD, true)).resolves.toBe('write');
    expect(mockStatObjects).not.toHaveBeenCalled();
    expect(mockSha).not.toHaveBeenCalled();
    expect(txUpdate).not.toHaveBeenCalled();
  });

  it('🔴 Κ2 άγνωστη θέση ⇒ unknown-placement, χωρίς ανάγνωση', async () => {
    mockBucketOf.mockImplementation(() => {
      throw new Error('unknown placement');
    });
    await expect(backfillContentSha256(db, REF, RECORD, false)).resolves.toBe('unknown-placement');
    expect(mockStatObjects).not.toHaveBeenCalled();
  });

  it('🔴 Κ2 αντικείμενο που λείπει · γενιά που χάθηκε στη μέτρηση ⇒ absent, καμία γραφή', async () => {
    mockStatObjects.mockResolvedValueOnce([]);
    await expect(backfillContentSha256(db, REF, RECORD, false)).resolves.toBe('absent');
    mockSha.mockResolvedValueOnce({ kind: 'absent' });
    await expect(backfillContentSha256(db, REF, RECORD, false)).resolves.toBe('absent');
    expect(txUpdate).not.toHaveBeenCalled();
  });

  it('🔴 Κ3 η εγγραφή μετακινήθηκε στο μεταξύ ⇒ not-this-object, καμία γραφή', async () => {
    txGet.mockResolvedValue({ exists: true, data: () => ({ storagePath: `${PATH}.replaced` }) });
    await expect(backfillContentSha256(db, REF, RECORD, false)).resolves.toBe('not-this-object');
    expect(txUpdate).not.toHaveBeenCalled();
  });

  it('🔴 Κ4 ίδιο αποτύπωμα ⇒ already-recorded, καμία γραφή', async () => {
    txGet.mockResolvedValue({ exists: true, data: () => ({ ...RECORD, contentSha256: SHA }) });
    await expect(backfillContentSha256(db, REF, RECORD, false)).resolves.toBe('already-recorded');
    expect(txUpdate).not.toHaveBeenCalled();
  });
});
