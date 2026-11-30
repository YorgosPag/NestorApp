/**
 * ADR-922 §3.15 — η μικρογραφία ακολουθεί την ΟΨΗ: ρυθμίσεις επιπέδου και πένες εταιρείας ξυπνούν την ουρά.
 *
 * | Μετάλλαξη | Κοκκινίζει |
 * |---|---|
 * | αλλαγή μόνο 3D/οθόνης ξυπνά απόδοση | «αλλαγή μόνο οθόνης ⇒ κανένα αρχείο» |
 * | αλλαγή αρχείου επιπέδου ξυπνά μόνο το νέο | «άλλαξε αρχείο ⇒ ΚΑΙ τα δύο» |
 * | αλλαγή `order` αγνοείται (δύο επίπεδα, ένα αρχείο) | «άλλαξε order ⇒ το αρχείο» |
 * | θόρυβος στις πένες (άκυρο κελί) ξυπνά απόδοση | «άκυρο κελί ⇒ καμία αλλαγή» |
 * | αρχείο άλλης εταιρείας μπαίνει στην ουρά | «🔐 άλλης εταιρείας ⇒ τίποτα» |
 * | ήδη τρέχουσα μικρογραφία μπαίνει στην ουρά | «ήδη τρέχουσα για την όψη ⇒ τίποτα» |
 */

jest.mock('firebase-functions/v1', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
  runWith: () => ({ firestore: { document: () => ({ onWrite: (f: unknown) => f }) } }),
}));

const fileGet = jest.fn();
jest.mock('firebase-admin', () => {
  const query = { where: () => query, get: async () => ({ docs: [] }) };
  return {
    firestore: () => ({
      collection: (name: string) => ({
        ...query,
        doc: () => ({ get: () => (name === 'files' ? fileGet() : Promise.resolve({ exists: false, data: () => undefined })) }),
      }),
    }),
  };
});

const enqueueSpy = jest.fn();
jest.mock('../dxf-thumbnail-refresh', () => ({
  enqueueThumbnailRefresh: (...args: unknown[]) => enqueueSpy(...args),
}));

import {
  enqueueViewRefreshFor,
  levelViewChangeFileIds,
  penTableViewChanged,
} from '../dxf-thumbnail-view-triggers';
import { DXF_THUMBNAIL_METHOD } from '../../generated/services/dxf-raster/dxf-thumbnail-recipe';
import { DEFAULT_PLAN_VIEW_DIGEST } from '../../generated/services/dxf-raster/plan-view';
import { PEN_TABLE_MM } from '../../generated/subapps/dxf-viewer/config/bim-pen-table';

const LEVEL = { companyId: 'c1', sceneFileId: 'file_1', order: 0, bimRenderSettings: null };

describe('levelViewChangeFileIds', () => {
  it('ρύθμιση κάτοψης ⇒ το αρχείο του επιπέδου', () => {
    expect(levelViewChangeFileIds(LEVEL, { ...LEVEL, bimRenderSettings: { drawingScale: 200 } })).toEqual(['file_1']);
  });

  it('🔴 αλλαγή μόνο οθόνης/3D ή άλλου πεδίου ⇒ κανένα αρχείο', () => {
    expect(levelViewChangeFileIds(LEVEL, { ...LEVEL, bimRenderSettings: { backgroundMode: 'dark' } })).toEqual([]);
    expect(levelViewChangeFileIds(LEVEL, { ...LEVEL, name: 'Ισόγειο' })).toEqual([]);
  });

  it('🔴 άλλαξε αρχείο ⇒ ΚΑΙ τα δύο (το παλιό χάνει την όψη του, το νέο την παίρνει)', () => {
    expect(levelViewChangeFileIds(LEVEL, { ...LEVEL, sceneFileId: 'file_2' })).toEqual(['file_1', 'file_2']);
  });

  it('άλλαξε order (ποιο επίπεδο κερδίζει) · γέννηση · διαγραφή ⇒ το αρχείο', () => {
    expect(levelViewChangeFileIds(LEVEL, { ...LEVEL, order: 3 })).toEqual(['file_1']);
    expect(levelViewChangeFileIds(null, LEVEL)).toEqual(['file_1']);
    expect(levelViewChangeFileIds(LEVEL, null)).toEqual(['file_1']);
  });

  it('επίπεδο χωρίς αρχείο ⇒ τίποτα', () => {
    expect(levelViewChangeFileIds(null, { ...LEVEL, sceneFileId: undefined })).toEqual([]);
  });
});

describe('penTableViewChanged', () => {
  it('αλλαγή πένας ⇒ ναι · ίδιες πένες ⇒ όχι', () => {
    const current = PEN_TABLE_MM[0][3];
    const other = PEN_TABLE_MM[15][5] === current ? PEN_TABLE_MM[0][0] : PEN_TABLE_MM[15][5];
    const pens = { overrides: { 1: { 3: other } } };
    expect(penTableViewChanged(null, pens)).toBe(true);
    expect(penTableViewChanged(pens, { ...pens, updatedAt: 'x' })).toBe(false);
  });

  it('🔴 άκυρο κελί (θόρυβος) ⇒ καμία αλλαγή στην επιλυμένη παλέτα', () => {
    expect(penTableViewChanged(null, { overrides: { 99: { 3: PEN_TABLE_MM[0][0] } } })).toBe(false);
  });
});

describe('enqueueViewRefreshFor', () => {
  const RECORD = {
    ext: 'dxf',
    companyId: 'c1',
    storagePath: 'companies/c1/files/file_1.dxf',
    thumbnailUrl: 'u',
    thumbnailStoragePath: 'p',
    thumbnailMethod: DXF_THUMBNAIL_METHOD,
  };
  beforeEach(() => jest.clearAllMocks());

  it('μπαγιάτικη για την όψη τώρα ⇒ εργασία με το αποτύπωμα της όψης', async () => {
    fileGet.mockResolvedValue({ exists: true, data: () => ({ ...RECORD, thumbnailViewDigest: 'old' }) });
    await expect(enqueueViewRefreshFor('file_1', 'c1')).resolves.toBe(true);
    expect(enqueueSpy).toHaveBeenCalledWith({ fileId: 'file_1', revision: null, viewDigest: DEFAULT_PLAN_VIEW_DIGEST });
  });

  it('ήδη τρέχουσα για την όψη ⇒ τίποτα', async () => {
    fileGet.mockResolvedValue({ exists: true, data: () => ({ ...RECORD, thumbnailViewDigest: DEFAULT_PLAN_VIEW_DIGEST }) });
    await expect(enqueueViewRefreshFor('file_1', 'c1')).resolves.toBe(false);
    expect(enqueueSpy).not.toHaveBeenCalled();
  });

  it('🔐 άλλης εταιρείας · στον κάδο · όχι DXF · χωρίς σκηνή ⇒ τίποτα', async () => {
    for (const data of [
      { ...RECORD, companyId: 'c2' },
      { ...RECORD, isDeleted: true },
      { ...RECORD, ext: 'pdf' },
      { ...RECORD, storagePath: undefined },
    ]) {
      fileGet.mockResolvedValue({ exists: true, data: () => ({ ...data, thumbnailViewDigest: 'old' }) });
      await expect(enqueueViewRefreshFor('file_1', 'c1')).resolves.toBe(false);
    }
    expect(enqueueSpy).not.toHaveBeenCalled();
  });
});
