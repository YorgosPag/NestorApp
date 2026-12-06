/**
 * @jest-environment node
 *
 * @fileoverview **Συμπλήρωση διαστάσεων και χρώματος** (ADR-899 §3.7 · ADR-923 §5.10.3) — ανά εγγραφή, ίδιος πυρήνας με τον trigger.
 *
 * Μεταλλάξεις που πρέπει να πιάσει:
 * - Σ1: εγγραφή με έγκυρες διαστάσεις / μη-raster / χωρίς μονοπάτι ξαναμετριέται.
 * - Σ2: το dry-run γράφει (αντικείμενο ή εγγραφή).
 * - Σ3: μέτρηση που ο trigger ήδη έκανε (metadata γενιάς) ξαναδιαβάζει bytes ή ξαναγράφει metadata.
 * - Σ4: η κεφαλίδα διαβάζεται χωρίς καρφωμένη γενιά ή ως ολόκληρο αρχείο.
 * - Σ5: γενιά που άλλαξε στο μεταξύ ⇒ η εγγραφή γράφεται παρ' όλα αυτά · άγνωστη θέση μαντεύεται.
 * - Σ6: εγγραφή με διαστάσεις αλλά χωρίς χρώμα (πριν τη 2γ) δεν ξαναμετριέται, ή ξαναγράφει metadata που ο trigger έγραψε.
 * - Σ7 (ADR-957 §3.25 Β4): εγγραφή χωρίς σημείο εστίασης δεν ρωτιέται · «κανένα σήμα» (`null`) ξαναρωτιέται · το dry-run
 *   κατεβάζει ολόκληρες εικόνες · πάνω από το όριο γράφεται `null` αντί για τίποτα.
 * - Β3 (ADR-957 §3.9 Φ3): βίντεο που δεν μετριέται / ξαναμετριέται μετά από `null` · ολόκληρη λήψη · dry-run γράφει.
 */

const mockStat = jest.fn();
const mockRead = jest.fn();
const mockWriteMetadata = jest.fn();
jest.mock('@/lib/storage/storage-object-stream', () => ({
  statStorageObject: (...args: unknown[]) => mockStat(...args),
  readStorageObjectGeneration: (...args: unknown[]) => mockRead(...args),
  writeStorageObjectMetadataIfGeneration: (...args: unknown[]) => mockWriteMetadata(...args),
}));

const BUCKET = { name: 'files-bucket' };
const mockBucketOf = jest.fn();
jest.mock('@/server/files/file-record-bucket', () => ({ fileRecordBucket: (record: unknown) => mockBucketOf(record) }));

const mockMetadata = jest.fn();
jest.mock('@/server/images/image-metadata', () => ({ readImageMetadata: (bytes: unknown) => mockMetadata(bytes) }));

const mockFocal = jest.fn();
jest.mock('@/services/listings/public-shelf-focal-point', () => ({
  detectFocalPointInBytes: (bytes: unknown) => mockFocal(bytes),
}));
const FOCAL = { x: 0.3, y: 0.6 };

import type { DocumentReference, Firestore } from 'firebase-admin/firestore';

import { buildMp4 } from '@/lib/media/__tests__/mp4-fixture';

import { backfillImageDimensions, backfillVideoFacts, needsImageMeasurement, needsVideoMeasurement } from '../image-dimensions-backfill';

const PATH = 'companies/c1/entities/property/p1/domains/sales/categories/photos/files/file_1.jpg';
const GENERATION = '1727000000123456789';
const RECORD = { storagePath: PATH, contentType: 'image/jpeg' };
const COLOUR = { model: 'rgb', channels: 3, hasAlpha: false, bitsPerSample: 8, density: 72, profile: null };

const txGet = jest.fn();
const txUpdate = jest.fn();
const db = { runTransaction: (fn: (tx: unknown) => Promise<unknown>) => fn({ get: txGet, update: txUpdate }) } as unknown as Firestore;
const REF = { id: 'file_1' } as unknown as DocumentReference;

beforeEach(() => {
  jest.clearAllMocks();
  mockBucketOf.mockReturnValue(BUCKET);
  mockStat.mockResolvedValue({ kind: 'found', generation: GENERATION, contentType: 'image/jpeg', size: 3_000_000, dimensions: null });
  mockRead.mockResolvedValue(Buffer.alloc(128 * 1024));
  mockMetadata.mockResolvedValue({ width: 4000, height: 3000, orientation: 6 });
  mockWriteMetadata.mockResolvedValue('written');
  mockFocal.mockResolvedValue(FOCAL);
  txGet.mockResolvedValue({ exists: true, data: () => RECORD });
});

describe('needsImageMeasurement', () => {
  it('🔴 Σ1 Σ7 μόνο raster · με μονοπάτι · χωρίς έγκυρες διαστάσεις ή χωρίς χρώμα ή χωρίς σημείο', () => {
    const MEASURED = { ...RECORD, imageDimensions: { width: 3000, height: 4000 }, imageColour: COLOUR };
    expect(needsImageMeasurement(RECORD)).toBe(true);
    expect(needsImageMeasurement({ ...RECORD, imageDimensions: { width: 0, height: 5 }, imageColour: COLOUR, imageFocalPoint: FOCAL })).toBe(true);
    expect(needsImageMeasurement({ ...MEASURED, imageFocalPoint: FOCAL })).toBe(false);
    // 🔴 Σ7 «κανένα σήμα» = ρωτήθηκε ⇒ ΟΧΙ ξανά· απόν = δεν ρωτήθηκε ⇒ ΝΑΙ
    expect(needsImageMeasurement({ ...MEASURED, imageFocalPoint: null })).toBe(false);
    expect(needsImageMeasurement(MEASURED)).toBe(true);
    // 🔴 Σ6 διαστάσεις χωρίς χρώμα ⇒ ΧΡΕΙΑΖΕΤΑΙ μέτρηση
    expect(needsImageMeasurement({ ...RECORD, imageDimensions: { width: 3000, height: 4000 } })).toBe(true);
    expect(needsImageMeasurement({ ...RECORD, contentType: 'application/pdf' })).toBe(false);
    expect(needsImageMeasurement({ ...RECORD, storagePath: '' })).toBe(false);
  });
});

describe('backfillImageDimensions', () => {
  it('🔴 Σ4 Σ7 εκτέλεση: κεφαλίδα + ολόκληρο της καρφωμένης γενιάς → metadata → εγγραφή (διαστάσεις ΘΕΑΤΗ + σημείο)', async () => {
    expect(await backfillImageDimensions(db, REF, RECORD, false)).toBe('write');
    expect(mockRead).toHaveBeenCalledTimes(2);
    expect(mockRead).toHaveBeenNthCalledWith(1, PATH, GENERATION, { bucket: BUCKET, range: { start: 0, end: 128 * 1024 - 1 } });
    expect(mockRead).toHaveBeenNthCalledWith(2, PATH, GENERATION, { bucket: BUCKET });
    expect(mockWriteMetadata).toHaveBeenCalledWith(PATH, GENERATION, { imageWidth: '3000', imageHeight: '4000' }, { bucket: BUCKET });
    expect(txUpdate).toHaveBeenCalledWith(REF, { imageDimensions: { width: 3000, height: 4000 }, imageFocalPoint: FOCAL });
  });

  it('🔴 Σ2 Σ7 dry-run: μέτρηση, ΚΑΜΙΑ γραφή — και ΚΑΜΙΑ πλήρης λήψη για το σημείο', async () => {
    expect(await backfillImageDimensions(db, REF, RECORD, true)).toBe('write');
    expect(mockRead).toHaveBeenCalledTimes(1);
    expect(mockFocal).not.toHaveBeenCalled();
    expect(mockWriteMetadata).not.toHaveBeenCalled();
    expect(txUpdate).not.toHaveBeenCalled();
  });

  it('🔴 Σ7 διαστάσεις + χρώμα υπάρχουν, σημείο όχι ⇒ ΜΟΝΟ η πλήρης λήψη, γράφεται το σημείο · πάνω από το όριο ⇒ τίποτα', async () => {
    const MEASURED = { ...RECORD, imageDimensions: { width: 1013, height: 1800 }, imageColour: COLOUR };
    mockStat.mockResolvedValue({ kind: 'found', generation: GENERATION, contentType: 'image/jpeg', size: 1, dimensions: { width: 1013, height: 1800 } });
    txGet.mockResolvedValue({ exists: true, data: () => MEASURED });
    expect(await backfillImageDimensions(db, REF, MEASURED, false)).toBe('write');
    expect(mockRead).toHaveBeenCalledTimes(1);
    expect(mockRead).toHaveBeenCalledWith(PATH, GENERATION, { bucket: BUCKET });
    expect(txUpdate).toHaveBeenCalledWith(REF, { imageDimensions: { width: 1013, height: 1800 }, imageFocalPoint: FOCAL });

    jest.clearAllMocks();
    mockBucketOf.mockReturnValue(BUCKET);
    mockStat.mockResolvedValue({ kind: 'found', generation: GENERATION, contentType: 'image/jpeg', size: 50 * 1024 * 1024 + 1, dimensions: { width: 1013, height: 1800 } });
    expect(await backfillImageDimensions(db, REF, MEASURED, false)).toBe('already-recorded');
    expect(mockRead).not.toHaveBeenCalled();
    expect(txUpdate).not.toHaveBeenCalled();
  });

  it('🔴 Σ3 ο trigger πρόλαβε (metadata γενιάς) και χρώμα + σημείο υπάρχουν ⇒ κανένα byte, καμία γραφή metadata, μόνο η εγγραφή', async () => {
    mockStat.mockResolvedValue({ kind: 'found', generation: GENERATION, contentType: 'image/jpeg', size: 1, dimensions: { width: 1013, height: 1800 } });
    expect(await backfillImageDimensions(db, REF, { ...RECORD, imageColour: COLOUR, imageFocalPoint: null }, false)).toBe('write');
    expect(mockRead).not.toHaveBeenCalled();
    expect(mockWriteMetadata).not.toHaveBeenCalled();
    expect(txUpdate).toHaveBeenCalledWith(REF, { imageDimensions: { width: 1013, height: 1800 } });
  });

  it('🔴 Σ6 διαστάσεις στο metadata αλλά ΧΩΡΙΣ χρώμα στην εγγραφή ⇒ κεφαλίδα, καμία γραφή metadata, γράφεται το χρώμα', async () => {
    mockStat.mockResolvedValue({ kind: 'found', generation: GENERATION, contentType: 'image/jpeg', size: 1, dimensions: { width: 3000, height: 4000 } });
    mockMetadata.mockResolvedValue({ width: 4000, height: 3000, orientation: 6, space: 'srgb', channels: 3, depth: 'uchar', density: 72 });
    txGet.mockResolvedValue({ exists: true, data: () => ({ ...RECORD, imageDimensions: { width: 3000, height: 4000 } }) });
    expect(await backfillImageDimensions(db, REF, { ...RECORD, imageDimensions: { width: 3000, height: 4000 }, imageFocalPoint: FOCAL }, false)).toBe('write');
    expect(mockRead).toHaveBeenCalledTimes(1);
    expect(mockWriteMetadata).not.toHaveBeenCalled();
    expect(txUpdate).toHaveBeenCalledWith(REF, {
      imageDimensions: { width: 3000, height: 4000 },
      imageColour: { ...COLOUR, profile: null },
    });
  });

  it('🔴 Σ5 γενιά άλλαξε ⇒ καμία εγγραφή · άγνωστη θέση ⇒ ονομασμένη, χωρίς ανάγνωση', async () => {
    mockWriteMetadata.mockResolvedValue('generation-changed');
    expect(await backfillImageDimensions(db, REF, RECORD, false)).toBe('generation-changed');
    expect(txUpdate).not.toHaveBeenCalled();
    mockBucketOf.mockImplementation(() => {
      throw new Error('unknown placement');
    });
    expect(await backfillImageDimensions(db, REF, { ...RECORD, storagePlacement: 'mars' }, false)).toBe('unknown-placement');
    expect(mockStat).toHaveBeenCalledTimes(1);
  });

  it('ονομασμένες εκβάσεις: απόν · μη μετρήσιμο · η εγγραφή δείχνει πια άλλο αντικείμενο', async () => {
    mockStat.mockResolvedValueOnce({ kind: 'absent' });
    expect(await backfillImageDimensions(db, REF, RECORD, false)).toBe('absent');
    mockMetadata.mockRejectedValueOnce(new Error('bad')).mockRejectedValueOnce(new Error('bad'));
    expect(await backfillImageDimensions(db, REF, RECORD, false)).toBe('not-measurable');
    txGet.mockResolvedValueOnce({ exists: true, data: () => ({ ...RECORD, storagePath: 'other.jpg' }) });
    expect(await backfillImageDimensions(db, REF, RECORD, false)).toBe('not-this-object');
    expect(txUpdate).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// 🎬 ADR-957 §3.9 Φ3 Β2 — τα βίντεο από τον ΙΔΙΟ βρόχο και τον ΙΔΙΟ πυρήνα (πραγματικός αναγνώστης, fixture VP9)
// ---------------------------------------------------------------------------

describe('backfillVideoFacts / needsVideoMeasurement', () => {
  const VIDEO_PATH = PATH.replace(/\.jpg$/, '.mp4');
  const VIDEO = { storagePath: VIDEO_PATH, contentType: 'video/mp4' };
  const VP9 = { codec: 'vp9', durationSec: 12, width: 1920, height: 1080, fastStart: false };
  const bytes = buildMp4({ videoFormat: 'vp09', h264Profile: null, durationSec: 12 });

  beforeEach(() => {
    mockStat.mockResolvedValue({ kind: 'found', generation: GENERATION, contentType: 'video/mp4', size: bytes.byteLength, dimensions: null });
    mockRead.mockImplementation(async (_path: string, _generation: string, options: { range: { start: number; end: number } }) =>
      bytes.subarray(options.range.start, options.range.end + 1));
    txGet.mockResolvedValue({ exists: true, data: () => VIDEO });
  });

  it('🔴 Β3 μόνο ISO-BMFF · με μονοπάτι · ΑΠΟΝ videoFacts (το `null` = ήδη μετρήθηκε)', () => {
    expect(needsVideoMeasurement(VIDEO)).toBe(true);
    expect(needsVideoMeasurement({ ...VIDEO, contentType: 'video/quicktime' })).toBe(true);
    expect(needsVideoMeasurement({ ...VIDEO, videoFacts: null })).toBe(false);
    expect(needsVideoMeasurement({ ...VIDEO, videoFacts: VP9 })).toBe(false);
    expect(needsVideoMeasurement({ ...VIDEO, contentType: 'video/webm' })).toBe(false);
    expect(needsVideoMeasurement({ ...VIDEO, storagePath: '' })).toBe(false);
    expect(needsImageMeasurement(VIDEO)).toBe(false);
  });

  it('🔴 Β3 VP9 ⇒ videoFacts.codec = vp9 — μόνο εύρη της καρφωμένης γενιάς, καμία γραφή στο αντικείμενο', async () => {
    expect(await backfillVideoFacts(db, REF, VIDEO, false)).toBe('write');
    expect(txUpdate).toHaveBeenCalledWith(REF, { videoFacts: VP9 });
    expect(mockWriteMetadata).not.toHaveBeenCalled();
    for (const call of mockRead.mock.calls) {
      expect(call[1]).toBe(GENERATION);
      expect(call[2]).toEqual({ bucket: BUCKET, range: expect.objectContaining({ start: expect.any(Number) }) });
    }
  });

  it('🔴 Β3 dry-run ⇒ καμία γραφή · ίδια τιμή ⇒ already-recorded · απόν / άγνωστη θέση ονομασμένα', async () => {
    expect(await backfillVideoFacts(db, REF, VIDEO, true)).toBe('write');
    expect(txUpdate).not.toHaveBeenCalled();
    txGet.mockResolvedValueOnce({ exists: true, data: () => ({ ...VIDEO, videoFacts: VP9 }) });
    expect(await backfillVideoFacts(db, REF, VIDEO, false)).toBe('already-recorded');
    mockStat.mockResolvedValueOnce({ kind: 'absent' });
    expect(await backfillVideoFacts(db, REF, VIDEO, false)).toBe('absent');
    mockBucketOf.mockImplementationOnce(() => {
      throw new Error('unknown placement');
    });
    expect(await backfillVideoFacts(db, REF, VIDEO, false)).toBe('unknown-placement');
    expect(txUpdate).not.toHaveBeenCalled();
  });

  it('🔴 Β3 δεν διαβάζεται ως βίντεο ⇒ null γράφεται μία φορά', async () => {
    const junk = Buffer.from('not an mp4 at all', 'latin1');
    mockStat.mockResolvedValue({ kind: 'found', generation: GENERATION, contentType: 'video/mp4', size: junk.byteLength, dimensions: null });
    mockRead.mockImplementation(async (_p: string, _g: string, options: { range: { start: number; end: number } }) =>
      junk.subarray(options.range.start, options.range.end + 1));
    expect(await backfillVideoFacts(db, REF, VIDEO, false)).toBe('write');
    expect(txUpdate).toHaveBeenCalledWith(REF, { videoFacts: null });
  });
});
