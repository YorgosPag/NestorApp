/**
 * @fileoverview 🖼️ **ADR-922 · §3.13 — ο ΕΝΑΣ γραφέας της εικόνας δημοσίευσης** (DXF · PDF — parser + rasterizers + I/O με mocks).
 *
 * | Μετάλλαξη | Κοκκινίζει |
 * |---|---|
 * | ξαναπόδοση όταν υπάρχει έκβαση (μη ιδεμπότητο) | «ιδεμποτία» |
 * | το PNG γράφεται αλλού από δίπλα στο πρωτότυπο / με download token | «ready» |
 * | λάθος συλλογή (εταιρικό αντί προσωπικού) | «διαμέρισμα» |
 * | βλάβη αποθήκευσης καταγράφεται ως `failed` (καταδικάζει σωστό σχέδιο) | «υποδομή» |
 * | σχέδιο που δεν διαβάζεται ΔΕΝ καταγράφεται (βρόχος αιτήσεων) | «περιεχόμενο» |
 * | το PDF περνά από τον κλάδο DXF / χάνει το πλήθος σελίδων / παίρνει τη μέθοδο του DXF | «PDF» |
 * | αιτία PDF (`protected`) δεν καταγράφεται ή γίνεται βλάβη υποδομής | «PDF — περιεχόμενο» |
 */

import { createHash } from 'node:crypto';
import { gzipSync } from 'zlib';

const mockParse = jest.fn();
const mockRasterize = jest.fn();
const mockRasterizePdf = jest.fn();
const mockSave = jest.fn();
const mockDownload = jest.fn();
const mockFile = jest.fn((path: string) => ({ save: (...a: unknown[]) => mockSave(path, ...a), download: () => mockDownload(path) }));

jest.mock('@/app/api/floorplans/process/floorplan-process.service', () => ({
  parseDxfScene: (...args: unknown[]) => mockParse(...args),
}));
jest.mock('@/services/dxf-raster/dxf-publish-rasterizer', () => ({
  rasterizeDxfForPublication: (...args: unknown[]) => mockRasterize(...args),
}));
jest.mock('../pdf-publish-rasterizer.server', () => ({
  rasterizePdfForPublication: (...args: unknown[]) => mockRasterizePdf(...args),
}));
jest.mock('@/server/files/file-record-bucket', () => ({
  fileRecordBucket: () => ({ file: (path: string) => mockFile(path) }),
}));

import { ensurePublishRaster } from '../publish-raster.service';
import { PUBLISH_RASTER_METHOD } from '../publish-raster';
import { PublishRasterContentError } from '../publish-raster-error';
import { SURVEY_SURFACE, surveyDxfText } from '@/lib/terrain/survey-import/__tests__/survey-spot-fixture';

const DXF_PUBLISH_RASTER_METHOD = PUBLISH_RASTER_METHOD.dxf;

const PATH = 'people/user-1/entities/property_dossier/pdos_a/domains/admin/categories/documents/files/file_a.dxf';
const DXF_BYTES = Buffer.from('0\nSECTION\n2\nENTITIES\n0\nENDSEC\n0\nEOF\n');

function firestore() {
  const update = jest.fn().mockResolvedValue(undefined);
  const doc = jest.fn(() => ({ update }));
  const collection = jest.fn(() => ({ doc }));
  return { db: { collection } as never, collection, doc, update };
}

const target = (over: Record<string, unknown> = {}) => ({
  custody: 'personal' as const,
  fileId: 'file_a',
  record: { ext: 'dxf', storagePath: PATH, ...over },
});

beforeEach(() => {
  jest.clearAllMocks();
  mockParse.mockResolvedValue({ scene: { entities: [{ type: 'line' }], layers: {} }, encoding: 'utf-8', warnings: [], parseTimeMs: 1 });
  mockRasterize.mockReturnValue({
    png: Buffer.from('png'), width: 3000, height: 2000, svgStats: { renderedEntities: 1, skippedEntities: 0 },
    framing: { bounds: { min: { x: 0, y: 0 }, max: { x: 3, y: 2 } }, inkedEntities: 1, excludedOutliers: 0 },
    worldFrame: { minX: -0.5, minY: -0.5, maxX: 3.5, maxY: 2.5 },
  });
  mockSave.mockResolvedValue(undefined);
  mockDownload.mockResolvedValue([DXF_BYTES]);
});

describe('ensurePublishRaster — DXF', () => {
  it('ιδεμποτία — καταγεγραμμένη έκβαση επιστρέφεται χωρίς καμία ανάγνωση ή απόδοση', async () => {
    const { db, update } = firestore();
    const failed = { status: 'failed', failure: 'unreadable', failedAt: 'x', method: DXF_PUBLISH_RASTER_METHOD } as const;
    await expect(ensurePublishRaster(db, target({ publishRaster: failed }))).resolves.toBe(failed);
    expect(mockDownload).not.toHaveBeenCalled();
    expect(mockParse).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('εκτός καταλόγου / χωρίς bytes ⇒ null, χωρίς I/O', async () => {
    const { db } = firestore();
    await expect(ensurePublishRaster(db, target({ ext: 'png' }))).resolves.toBeNull();
    await expect(ensurePublishRaster(db, target({ storagePath: '' }))).resolves.toBeNull();
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it('ready — PNG δίπλα στο πρωτότυπο, ιδιωτικό (χωρίς token), έκβαση στο ΠΡΟΣΩΠΙΚΟ διαμέρισμα', async () => {
    const { db, collection, doc, update } = firestore();
    const state = await ensurePublishRaster(db, target());

    expect(state).toEqual(expect.objectContaining({ status: 'ready', width: 3000, height: 2000 }));
    // 📍 ADR-897 §3.7 — το παράθυρο του σειριοποιητή γίνεται το παράθυρο πηγής του manifest, σε μονάδες σχεδίου.
    expect(state).toEqual(expect.objectContaining({ sourceFrame: { space: 'dxf-world', minX: -0.5, minY: -0.5, maxX: 3.5, maxY: 2.5 } }));
    expect(mockSave).toHaveBeenCalledTimes(1);
    const [savedPath, , options] = mockSave.mock.calls[0] as [string, Buffer, { metadata: { metadata: Record<string, string> } }];
    expect(savedPath).toBe(`${PATH}.publish.png`);
    expect(options.metadata.metadata).not.toHaveProperty('firebaseStorageDownloadTokens');
    expect(collection).toHaveBeenCalledWith('files_personal');
    expect(doc).toHaveBeenCalledWith('file_a');
    expect(update).toHaveBeenCalledWith({ publishRaster: state });
    expect(state).toEqual(expect.objectContaining({ method: DXF_PUBLISH_RASTER_METHOD, excludedOutliers: 0 }));
  });

  it('ADR-922 §3.8 — η έκβαση κρατά το sha256 των ΙΔΙΩΝ bytes που γράφτηκαν (ταυτότητα από το περιεχόμενο)', async () => {
    const { db } = firestore();
    const state = await ensurePublishRaster(db, target());
    const [, savedPng] = mockSave.mock.calls[0] as [string, Buffer];
    const expected = createHash('sha256').update(savedPng).digest('hex');
    expect(state).toEqual(expect.objectContaining({ status: 'ready', contentHash: expected }));
  });

  it('ADR-922 §3.6 — έτοιμη έκβαση ΠΑΛΙΟΤΕΡΗΣ μεθόδου ξαναποδίδεται, με τα αδέσποτα καταγεγραμμένα', async () => {
    const { db, update } = firestore();
    mockRasterize.mockReturnValueOnce({
      png: Buffer.from('png'), width: 3000, height: 2117, svgStats: { renderedEntities: 3507, skippedEntities: 13 },
      framing: { bounds: { min: { x: 0, y: 0 }, max: { x: 3, y: 2 } }, inkedEntities: 2960, excludedOutliers: 2 },
    });
    const legacy = { status: 'ready', width: 3000, height: 770, renderedAt: 'x' } as const;
    const state = await ensurePublishRaster(db, target({ publishRaster: legacy }));
    expect(mockParse).toHaveBeenCalledTimes(1);
    expect(state).toEqual(expect.objectContaining({ status: 'ready', height: 2117, method: DXF_PUBLISH_RASTER_METHOD, excludedOutliers: 2 }));
    expect(update).toHaveBeenCalledWith({ publishRaster: state });
  });

  it('συμπιεσμένο DXF (gzip) ⇒ ο parser παίρνει τα ΑΠΟΣΥΜΠΙΕΣΜΕΝΑ bytes', async () => {
    const { db } = firestore();
    await ensurePublishRaster(db, target(), gzipSync(DXF_BYTES));
    expect(mockDownload).not.toHaveBeenCalled();
    expect((mockParse.mock.calls[0] as [Buffer])[0].equals(DXF_BYTES)).toBe(true);
  });

  it('περιεχόμενο — μη αναγνώσιμο · χωρίς σχεδιάσιμα ⇒ `failed` ΚΑΤΑΓΡΑΦΕΤΑΙ (καμία νέα αίτηση μετά)', async () => {
    const { db, update } = firestore();
    mockParse.mockRejectedValueOnce(new Error('bad group code'));
    await expect(ensurePublishRaster(db, target())).resolves.toEqual(expect.objectContaining({ status: 'failed', failure: 'unreadable' }));

    mockRasterize.mockReturnValueOnce({
      png: Buffer.from(''), width: 1, height: 1, svgStats: { renderedEntities: 0, skippedEntities: 4 },
      framing: { bounds: null, inkedEntities: 0, excludedOutliers: 0 },
    });
    await expect(ensurePublishRaster(db, target())).resolves.toEqual(expect.objectContaining({ status: 'failed', failure: 'empty-drawing' }));

    // ADR-922 §3.6 — ο σειριοποιητής «απέδωσε» κείμενα (αόρατα χωρίς γραμματοσειρά) αλλά ΤΙΠΟΤΑ δεν άφησε μελάνι.
    mockRasterize.mockReturnValueOnce({
      png: Buffer.from('blank'), width: 3000, height: 2000, svgStats: { renderedEntities: 5, skippedEntities: 0 },
      framing: { bounds: null, inkedEntities: 0, excludedOutliers: 0 },
    });
    await expect(ensurePublishRaster(db, target())).resolves.toEqual(expect.objectContaining({ status: 'failed', failure: 'empty-drawing' }));
    expect(update).toHaveBeenCalledTimes(3);
    expect(mockSave).not.toHaveBeenCalled();
  });

  it('υποδομή — βλάβη αποθήκευσης ΠΕΤΑ και ΔΕΝ καταγράφει τίποτα (η επόμενη κλήση ξαναδοκιμάζει)', async () => {
    const { db, update } = firestore();
    mockSave.mockRejectedValueOnce(new Error('503 storage'));
    await expect(ensurePublishRaster(db, target())).rejects.toThrow('503 storage');
    mockDownload.mockRejectedValueOnce(new Error('network'));
    await expect(ensurePublishRaster(db, target())).rejects.toThrow('network');
    expect(update).not.toHaveBeenCalled();
  });
});

describe('ensurePublishRaster — 🏔️ τεκμήριο υψομέτρων (ADR-866 §2.15 Φ3 · ADR-920 §14.15, dxf 7)', () => {
  // Επιφάνεια που περνά τον κριτή: από το dxf 6 το τεκμήριο μετρά μόνο ό,τι θα δημοσιευόταν (κοινό fixture).
  const SURVEY_DXF = Buffer.from(surveyDxfText(SURVEY_SURFACE));

  it('ready — τα υψόμετρα του ΙΔΙΟΥ αρχείου γράφονται στο manifest', async () => {
    const { db } = firestore();
    const state = await ensurePublishRaster(db, target(), SURVEY_DXF);
    expect(state).toEqual(expect.objectContaining({ status: 'ready', surveySpotHeights: 4 }));
  });

  it('συμπιεσμένο — μετριούνται τα ΑΠΟΣΥΜΠΙΕΣΜΕΝΑ bytes', async () => {
    const { db } = firestore();
    const state = await ensurePublishRaster(db, target(), gzipSync(SURVEY_DXF));
    expect(state).toEqual(expect.objectContaining({ surveySpotHeights: 4 }));
  });

  it('failed — DXF μόνο με σημεία δεν αφήνει μελάνι, αλλά τα υψόμετρα καταγράφονται', async () => {
    const { db } = firestore();
    mockRasterize.mockReturnValueOnce({
      png: Buffer.from(''), width: 1, height: 1, svgStats: { renderedEntities: 0, skippedEntities: 2 },
      framing: { bounds: null, inkedEntities: 0, excludedOutliers: 0 },
    });
    const state = await ensurePublishRaster(db, target(), SURVEY_DXF);
    expect(state).toEqual(expect.objectContaining({ status: 'failed', failure: 'empty-drawing', surveySpotHeights: 4 }));
  });

  it('σχέδιο χωρίς υψόμετρα ⇒ 0 (μετρημένο «όχι», ≠ «δεν ξέρουμε»)', async () => {
    const { db } = firestore();
    const state = await ensurePublishRaster(db, target());
    expect(state).toEqual(expect.objectContaining({ status: 'ready', surveySpotHeights: 0 }));
  });
});

describe('ensurePublishRaster — PDF (ADR-922 §3.13)', () => {
  const PDF_PATH = PATH.replace(/\.dxf$/, '.pdf');
  const pdfTarget = (over: Record<string, unknown> = {}) => target({ ext: 'pdf', storagePath: PDF_PATH, ...over });

  beforeEach(() => {
    mockRasterizePdf.mockResolvedValue({
      png: Buffer.from('pdf-png'), width: 2120, height: 3000, sourcePages: 3,
      sourceFrame: { space: 'pdf-page', minX: 0.1, minY: 0.2, maxX: 0.9, maxY: 0.8 },
    });
  });

  it('PDF — ο κλάδος PDF (όχι ο parser DXF), PNG δίπλα στο πρωτότυπο, πλήθος σελίδων + μέθοδος PDF στην έκβαση', async () => {
    const { db, update } = firestore();
    const state = await ensurePublishRaster(db, pdfTarget());

    expect(mockParse).not.toHaveBeenCalled();
    expect(mockRasterizePdf).toHaveBeenCalledTimes(1);
    const [savedPath, , options] = mockSave.mock.calls[0] as [string, Buffer, { metadata: { metadata: Record<string, string> } }];
    expect(savedPath).toBe(`${PDF_PATH}.publish.png`);
    expect(options.metadata.metadata).toEqual({ derivedFrom: 'file_a', source: 'pdf-publish-raster' });
    expect(state).toEqual(expect.objectContaining({ status: 'ready', width: 2120, height: 3000, sourcePages: 3, method: PUBLISH_RASTER_METHOD.pdf }));
    // 📍 ADR-897 §3.7 — το παράθυρο της σελίδας καταγράφεται αυτούσιο.
    expect(state).toEqual(expect.objectContaining({ sourceFrame: { space: 'pdf-page', minX: 0.1, minY: 0.2, maxX: 0.9, maxY: 0.8 } }));
    expect(state).not.toHaveProperty('excludedOutliers');
    expect(update).toHaveBeenCalledWith({ publishRaster: state });
  });

  it('📐 ADR-340 §3.13 — τα γεγονότα μέτρησης της σελίδας μπαίνουν στο manifest αυτούσια', async () => {
    const pdfFacts = {
      pageSizePt: { width: 1190.55, height: 841.89 },
      embeddedScales: [{ label: '1:100', metresPerPoint: 0.0352777, areaFraction: 0.8 }],
    };
    mockRasterizePdf.mockResolvedValueOnce({
      png: Buffer.from('pdf-png'), width: 3000, height: 2121, sourcePages: 1, sourceFrame: null, pdfFacts,
    });
    const { db } = firestore();
    const state = await ensurePublishRaster(db, pdfTarget());
    expect(state).toEqual(expect.objectContaining({ status: 'ready', method: PUBLISH_RASTER_METHOD.pdf, ...pdfFacts }));
  });

  it('📐 γεγονότα που δεν διαβάστηκαν (`pdfFacts: null`) ⇒ η εικόνα βγαίνει, χωρίς ΚΑΝΕΝΑ από τα δύο πεδία', async () => {
    mockRasterizePdf.mockResolvedValueOnce({
      png: Buffer.from('pdf-png'), width: 3000, height: 2121, sourcePages: 1, sourceFrame: null, pdfFacts: null,
    });
    const { db } = firestore();
    const state = await ensurePublishRaster(db, pdfTarget());
    expect(state).toEqual(expect.objectContaining({ status: 'ready' }));
    expect(state).not.toHaveProperty('pageSizePt');
    expect(state).not.toHaveProperty('embeddedScales');
  });

  it('ιδεμποτία ανά είδος — έκβαση PDF της τρέχουσας μεθόδου PDF ⇒ καμία απόδοση', async () => {
    const { db } = firestore();
    const ready = {
      status: 'ready', width: 1, height: 1, renderedAt: 'x', method: PUBLISH_RASTER_METHOD.pdf,
      sourceFrame: { space: 'pdf-page', minX: 0, minY: 0, maxX: 1, maxY: 1 },
    } as const;
    await expect(ensurePublishRaster(db, pdfTarget({ publishRaster: ready }))).resolves.toBe(ready);
    expect(mockRasterizePdf).not.toHaveBeenCalled();
  });

  it('PDF — περιεχόμενο: `protected` ΚΑΤΑΓΡΑΦΕΤΑΙ ως αιτία· άλλη εξαίρεση (υποδομή) ΠΕΤΑ χωρίς καταγραφή', async () => {
    const { db, update } = firestore();
    mockRasterizePdf.mockRejectedValueOnce(new PublishRasterContentError('protected', 'No password given'));
    await expect(ensurePublishRaster(db, pdfTarget())).resolves.toEqual(
      expect.objectContaining({ status: 'failed', failure: 'protected', method: PUBLISH_RASTER_METHOD.pdf }),
    );
    expect(update).toHaveBeenCalledTimes(1);

    mockRasterizePdf.mockRejectedValueOnce(new Error('native canvas binding missing'));
    await expect(ensurePublishRaster(db, pdfTarget())).rejects.toThrow('native canvas binding missing');
    expect(update).toHaveBeenCalledTimes(1);
    expect(mockSave).not.toHaveBeenCalled();
  });
});
