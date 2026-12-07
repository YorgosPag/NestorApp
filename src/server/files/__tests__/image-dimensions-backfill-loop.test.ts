/**
 * @jest-environment node
 *
 * @fileoverview **Ο ΕΝΑΣ βρόχος συμπλήρωσης μετρημένων γεγονότων** (ADR-899 §3.7.4) — `runImageDimensionsBackfill`.
 *
 * Η λογική ανά εγγραφή ελέγχεται αλλού (`image-dimensions-backfill.test` · `content-sha256-backfill.test`)· εδώ μόνο
 * ό,τι ζει **στον βρόχο**: ποιος μετριέται, πού καταγράφεται, πότε αναβάλλεται το αποτύπωμα.
 *
 * Μεταλλάξεις που πρέπει να πιάσει:
 * - Λ1: εγγραφή με έγκυρο αποτύπωμα / χωρίς μονοπάτι ρωτιέται για αποτύπωμα.
 * - Λ2: το αποτύπωμα καταγράφεται στους μετρητές των διαστάσεων (ή το αντίστροφο) — μια εικόνα μετρά και στα δύο.
 * - Λ3: μετά την προθεσμία το αποτύπωμα **δεν** αναβάλλεται (ή αναβάλλεται χωρίς να μετρηθεί ως `deferred`)·
 *   οι διαστάσεις σταματούν μαζί του.
 * - Λ4: το dry-run αναβάλλει (δεν διαβάζει bytes ούτως ή άλλως — η αναβολή θα έκρυβε υποψήφιους από την καταμέτρηση).
 * - Λ5: βλάβη μιας εγγραφής σπάει τον βρόχο ή χάνεται από την αναφορά.
 * - Λ6: παραλείπεται ένα από τα δύο διαμερίσματα αρχείων (ADR-866 §5.2).
 */

const mockHash = jest.fn();
jest.mock('@/server/files/content-sha256-backfill', () => ({
  backfillContentSha256: (...args: unknown[]) => mockHash(...args),
}));

/** Άγνωστη θέση ⇒ οι διαστάσεις καταλήγουν `unknown-placement` χωρίς κανένα I/O. */
jest.mock('@/server/files/file-record-bucket', () => ({
  fileRecordBucket: () => {
    throw new Error('unknown placement');
  },
}));

const mockStat = jest.fn();
jest.mock('@/lib/storage/storage-object-stream', () => ({
  statStorageObject: (...args: unknown[]) => mockStat(...args),
  readStorageObjectGeneration: jest.fn(),
  writeStorageObjectMetadataIfGeneration: jest.fn(),
}));

/** Σελίδες ανά συλλογή — ο βρόχος βλέπει ό,τι θα του έδινε η σελιδοποίηση. */
const pages = new Map<string, Array<Array<{ id: string; data: () => Record<string, unknown>; ref: { id: string } }>>>();
jest.mock('@/lib/admin-batch-utils', () => ({
  BATCH_SIZE_READ: 500,
  processAdminBatch: async (query: { collection: string }, _size: number, onBatch: (docs: unknown[]) => Promise<void>) => {
    for (const page of pages.get(query.collection) ?? []) await onBatch(page);
    return { totalProcessed: 0, results: [] };
  },
}));

import type { Firestore } from 'firebase-admin/firestore';

import { COLLECTIONS } from '@/config/firestore-collections';

import { CONTENT_HASH_BUDGET_MS, runImageDimensionsBackfill } from '../image-dimensions-backfill';

const SHA = 'a'.repeat(64);
const PATH = 'companies/c1/entities/property/p1/domains/sales/categories/photos/files/f.pdf';
const IMAGE_PATH = 'companies/c1/entities/property/p1/domains/sales/categories/photos/files/f.jpg';

const db = {
  collection: (collection: string) => ({ orderBy: () => ({ collection }) }),
} as unknown as Firestore;

function doc(id: string, data: Record<string, unknown>) {
  return { id, data: () => data, ref: { id } };
}

const PDF_NO_HASH = { storagePath: PATH, contentType: 'application/pdf' };
const PDF_HASHED = { storagePath: PATH, contentType: 'application/pdf', contentSha256: SHA };
const IMAGE_NO_FACTS = { storagePath: IMAGE_PATH, contentType: 'image/jpeg' };

let now = 1_000_000;

beforeEach(() => {
  jest.clearAllMocks();
  pages.clear();
  now = 1_000_000;
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  mockHash.mockResolvedValue('write');
});

afterEach(() => jest.restoreAllMocks());

describe('runImageDimensionsBackfill — ο βρόχος', () => {
  it('Λ1: ρωτά αποτύπωμα μόνο όπου λείπει (όχι με έγκυρο hash, όχι χωρίς μονοπάτι)', async () => {
    pages.set(COLLECTIONS.FILES, [[
      doc('a', PDF_NO_HASH),
      doc('b', PDF_HASHED),
      doc('c', { contentType: 'application/pdf' }),
      doc('d', { ...PDF_NO_HASH, contentSha256: 'not-a-sha' }),
    ]]);
    const [files] = await runImageDimensionsBackfill(db, false);
    expect(files.scanned).toBe(4);
    expect(files.contentHash.candidates).toBe(2);
    expect(mockHash.mock.calls.map((c) => (c[1] as { id: string }).id)).toEqual(['a', 'd']);
    expect(files.contentHash.outcomes).toEqual({ write: 2 });
  });

  it('Λ2: μια εικόνα μετρά ΚΑΙ στις διαστάσεις ΚΑΙ στο αποτύπωμα, σε χωριστούς μετρητές', async () => {
    pages.set(COLLECTIONS.FILES, [[doc('img', IMAGE_NO_FACTS), doc('pdf', PDF_NO_HASH)]]);
    mockHash.mockResolvedValueOnce('write').mockResolvedValueOnce('already-recorded');
    const [files] = await runImageDimensionsBackfill(db, false);
    expect(files.candidates).toBe(1);
    expect(files.outcomes).toEqual({ 'unknown-placement': 1 });
    expect(files.contentHash.candidates).toBe(2);
    expect(files.contentHash.outcomes).toEqual({ write: 1, 'already-recorded': 1 });
    expect(mockStat).not.toHaveBeenCalled();
  });

  it('Λ3: μετά τον προϋπολογισμό το αποτύπωμα αναβάλλεται και μετριέται — οι διαστάσεις συνεχίζουν', async () => {
    pages.set(COLLECTIONS.FILES, [[doc('before', PDF_NO_HASH)], [doc('img', IMAGE_NO_FACTS), doc('pdf', PDF_NO_HASH)]]);
    mockHash.mockImplementation(async () => {
      now += CONTENT_HASH_BUDGET_MS + 1;
      return 'write';
    });
    const [files] = await runImageDimensionsBackfill(db, false);
    expect(mockHash).toHaveBeenCalledTimes(1);
    expect(files.contentHash).toEqual({ candidates: 3, outcomes: { write: 1 }, deferred: 2 });
    expect(files.candidates).toBe(1);
    expect(files.outcomes).toEqual({ 'unknown-placement': 1 });
  });

  it('Λ3: η προθεσμία είναι ΚΟΙΝΗ για τα δύο διαμερίσματα — δεν ξαναρχίζει στο δεύτερο', async () => {
    pages.set(COLLECTIONS.FILES, [[doc('a', PDF_NO_HASH)]]);
    pages.set(COLLECTIONS.FILES_PERSONAL, [[doc('p', PDF_NO_HASH)]]);
    mockHash.mockImplementation(async () => {
      now += CONTENT_HASH_BUDGET_MS + 1;
      return 'write';
    });
    const [files, personal] = await runImageDimensionsBackfill(db, false);
    expect(files.contentHash.deferred).toBe(0);
    expect(personal.contentHash).toEqual({ candidates: 1, outcomes: {}, deferred: 1 });
  });

  it('Λ4: το dry-run δεν αναβάλλει — μετρά όλους τους υποψήφιους, με dryRun=true', async () => {
    now = 1_000_000;
    pages.set(COLLECTIONS.FILES, [[doc('a', PDF_NO_HASH), doc('b', PDF_NO_HASH)]]);
    mockHash.mockImplementation(async () => {
      now += CONTENT_HASH_BUDGET_MS + 1;
      return 'write';
    });
    const [files] = await runImageDimensionsBackfill(db, true);
    expect(files.contentHash).toEqual({ candidates: 2, outcomes: { 'write': 2 }, deferred: 0 });
    expect(mockHash.mock.calls.every((c) => c[3] === true)).toBe(true);
  });

  it('Λ5: βλάβη μιας εγγραφής καταγράφεται και ο βρόχος συνεχίζει', async () => {
    pages.set(COLLECTIONS.FILES, [[doc('bad', PDF_NO_HASH), doc('good', PDF_NO_HASH)]]);
    mockHash.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce('write');
    const [files] = await runImageDimensionsBackfill(db, false);
    expect(files.failed).toBe(1);
    expect(files.errors).toEqual(['bad: boom']);
    expect(files.contentHash.outcomes).toEqual({ write: 1 });
  });

  it('Λ6: σαρώνει και τα δύο διαμερίσματα, με αναφορά ανά συλλογή', async () => {
    pages.set(COLLECTIONS.FILES, [[doc('a', PDF_NO_HASH)]]);
    pages.set(COLLECTIONS.FILES_PERSONAL, [[doc('p', PDF_NO_HASH), doc('q', PDF_HASHED)]]);
    const tallies = await runImageDimensionsBackfill(db, false);
    expect(tallies.map((t) => [t.collection, t.scanned, t.contentHash.candidates])).toEqual([
      [COLLECTIONS.FILES, 1, 1],
      [COLLECTIONS.FILES_PERSONAL, 2, 1],
    ]);
  });
});
