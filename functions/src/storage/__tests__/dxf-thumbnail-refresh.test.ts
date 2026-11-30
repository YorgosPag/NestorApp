/**
 * ADR-922 §3.12 — η μικρογραφία ακολουθεί το σχέδιο: έναυσμα σε κάθε νέο `revision`, ουρά με καθυστέρηση, παράλειψη όταν
 * πρόλαβε νεότερη αποθήκευση.
 *
 * | Μετάλλαξη | Κοκκινίζει |
 * |---|---|
 * | έναυσμα σε κάθε εγγραφή του `files` (όχι μόνο σε αλλαγή `revision`) | «άλλαξε κάτι άλλο» |
 * | έναυσμα και όταν η μικρογραφία είναι ήδη τρέχουσα (βρόχος με τη σφραγίδα) | «ήδη τρέχουσα» |
 * | η εργασία αποδίδει παρότι ήρθε νεότερο `revision` | «νεότερο revision ⇒ καμία απόδοση» |
 * | χωρίς καθυστέρηση / χωρίς ντετερμινιστικό id | «enqueue με καθυστέρηση και id» |
 * | το «ήδη στην ουρά» ρίχνει το έναυσμα | «ήδη στην ουρά» |
 * | (§3.15) ο εργάτης αγνοεί την όψη όταν το περιεχόμενο είναι τρέχον | «το επίπεδο έχει άλλη όψη ⇒ απόδοση» |
 * | (§3.15) εργασία παλιάς όψης αποδίδει παρότι η όψη άλλαξε ξανά | «η όψη άλλαξε ξανά ⇒ καμία απόδοση» |
 */

jest.mock('firebase-functions/v1', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
  runWith: () => ({ firestore: { document: () => ({ onWrite: (f: unknown) => f }) } }),
}));
jest.mock('firebase-functions/v2/tasks', () => ({ onTaskDispatched: (_o: unknown, f: unknown) => f }));

const enqueueSpy = jest.fn();
jest.mock('firebase-admin/functions', () => ({
  getFunctions: () => ({ taskQueue: () => ({ enqueue: (...a: unknown[]) => enqueueSpy(...a) }) }),
}));

const getSpy = jest.fn();
/** §3.15 — οι είσοδοι όψης: επίπεδα (ερώτημα) + πένες (έγγραφο), χωριστά από την εγγραφή `files`. */
const levelDocs: Array<{ id: string; data: () => Record<string, unknown> }> = [];
let penDoc: Record<string, unknown> | null = null;
jest.mock('firebase-admin', () => {
  const query = { where: () => query, get: async () => ({ docs: levelDocs }) };
  const penGet = async () => ({ id: 'c1', exists: penDoc !== null, data: () => penDoc ?? undefined });
  return {
    firestore: () => ({
      collection: (name: string) => ({
        ...query,
        doc: () => ({ get: () => (name === 'dxf_viewer_pen_tables' ? penGet() : getSpy()) }),
      }),
    }),
  };
});

const renderSpy = jest.fn();
jest.mock('../dxf-thumbnail-render', () => ({
  renderDxfThumbnail: (...args: unknown[]) => renderSpy(...args),
}));

import {
  onDxfSceneRevision,
  refreshTaskOf,
  runDxfThumbnailRefresh,
  thumbnailRefreshDue,
  thumbnailRefreshTaskId,
} from '../dxf-thumbnail-refresh';
import { DXF_THUMBNAIL_METHOD, DXF_THUMBNAIL_SETTLE_SECONDS } from '../../generated/services/dxf-raster/dxf-thumbnail-recipe';
import { DEFAULT_PLAN_VIEW_DIGEST, planViewOf } from '../../generated/services/dxf-raster/plan-view';

const VIEW_200 = { levelSettings: { drawingScale: 200 }, penOverrides: null };

const STALE = { ext: 'dxf', revision: 13, thumbnailUrl: 'u', thumbnailStoragePath: 'p', thumbnailMethod: DXF_THUMBNAIL_METHOD };

describe('thumbnailRefreshDue', () => {
  it('νέο revision DXF, μπαγιάτικη μικρογραφία ⇒ αυτό το revision', () => {
    expect(thumbnailRefreshDue({ ...STALE, revision: 12 }, STALE)).toBe(13);
  });

  it('γέννηση από τον viewer (καμία προηγούμενη εγγραφή) ⇒ revision', () => {
    expect(thumbnailRefreshDue(null, { ext: 'dxf', revision: 1 })).toBe(1);
  });

  it('🔴 άλλαξε κάτι άλλο (ίδιο revision) ⇒ τίποτα', () => {
    expect(thumbnailRefreshDue(STALE, { ...STALE, displayName: 'x' })).toBeNull();
  });

  it('🔴 ήδη τρέχουσα (π.χ. η εγγραφή ΤΗΣ σφραγίδας) ⇒ τίποτα', () => {
    expect(thumbnailRefreshDue({ ...STALE, revision: 12 }, { ...STALE, thumbnailSourceRevision: 13 })).toBeNull();
  });

  it('όχι DXF · στον κάδο · διαγραφή · χωρίς revision ⇒ τίποτα', () => {
    expect(thumbnailRefreshDue(null, { ...STALE, ext: 'pdf' })).toBeNull();
    expect(thumbnailRefreshDue(null, { ...STALE, isDeleted: true })).toBeNull();
    expect(thumbnailRefreshDue(STALE, null)).toBeNull();
    expect(thumbnailRefreshDue(null, { ext: 'dxf' })).toBeNull();
  });
});

describe('onDxfSceneRevision', () => {
  type Handler = (change: unknown, context: unknown) => Promise<void>;
  const handler = onDxfSceneRevision as unknown as Handler;
  const snap = (data: Record<string, unknown> | null) => ({ exists: data !== null, data: () => data });

  beforeEach(() => jest.clearAllMocks());

  it('enqueue με καθυστέρηση και ντετερμινιστικό id', async () => {
    enqueueSpy.mockResolvedValue(undefined);
    await handler({ before: snap({ ...STALE, revision: 12 }), after: snap(STALE) }, { params: { docId: 'file_1' } });
    expect(enqueueSpy).toHaveBeenCalledWith(
      { fileId: 'file_1', revision: 13 },
      { scheduleDelaySeconds: DXF_THUMBNAIL_SETTLE_SECONDS, id: thumbnailRefreshTaskId({ fileId: 'file_1', revision: 13 }) },
    );
  });

  it('ήδη στην ουρά (επανάληψη trigger) ⇒ σιωπηλά εντάξει', async () => {
    enqueueSpy.mockRejectedValue({ code: 'functions/task-already-exists' });
    await expect(
      handler({ before: snap({ ...STALE, revision: 12 }), after: snap(STALE) }, { params: { docId: 'file_1' } }),
    ).resolves.toBeUndefined();
  });

  it('άλλο σφάλμα ουράς ⇒ πετά (ξαναδοκιμάζει το trigger)', async () => {
    enqueueSpy.mockRejectedValue(new Error('unavailable'));
    await expect(
      handler({ before: snap({ ...STALE, revision: 12 }), after: snap(STALE) }, { params: { docId: 'file_1' } }),
    ).rejects.toThrow('unavailable');
  });
});

describe('refreshTaskOf · thumbnailRefreshTaskId (§3.15)', () => {
  it('δέχεται εργασία έκδοσης και εργασία όψης· απορρίπτει κακοσχηματισμένο φορτίο', () => {
    expect(refreshTaskOf({ fileId: 'f', revision: 3 })).toEqual({ fileId: 'f', revision: 3 });
    expect(refreshTaskOf({ fileId: 'f', revision: null, viewDigest: 'abc' })).toEqual({ fileId: 'f', revision: null, viewDigest: 'abc' });
    expect(refreshTaskOf({ fileId: '', revision: 3 })).toBeNull();
    expect(refreshTaskOf({ fileId: 'f', revision: '3' })).toBeNull();
    expect(refreshTaskOf({ fileId: 'f', revision: 3, viewDigest: '' })).toBeNull();
    expect(refreshTaskOf(null)).toBeNull();
  });

  it('το id της εργασίας έκδοσης ΔΕΝ άλλαξε· η εργασία όψης παίρνει το αποτύπωμα', () => {
    expect(thumbnailRefreshTaskId({ fileId: 'f', revision: 3 })).toBe('dxfthumb-f-r3');
    expect(thumbnailRefreshTaskId({ fileId: 'f', revision: null, viewDigest: 'abc' })).toBe('dxfthumb-f-r0-vabc');
  });
});

describe('runDxfThumbnailRefresh', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    renderSpy.mockResolvedValue({ status: 'rendered' });
    levelDocs.splice(0, levelDocs.length);
    penDoc = null;
  });

  it('ίδιο revision, μπαγιάτικη ⇒ απόδοση με την εγγραφή', async () => {
    getSpy.mockResolvedValue({ exists: true, data: () => STALE });
    await runDxfThumbnailRefresh({ fileId: 'file_1', revision: 13 });
    expect(renderSpy).toHaveBeenCalledWith({ fileId: 'file_1', record: STALE });
  });

  it('🔴 νεότερο revision ⇒ καμία απόδοση (την αναλαμβάνει η δική του εργασία)', async () => {
    getSpy.mockResolvedValue({ exists: true, data: () => ({ ...STALE, revision: 14 }) });
    await runDxfThumbnailRefresh({ fileId: 'file_1', revision: 13 });
    expect(renderSpy).not.toHaveBeenCalled();
  });

  it('ήδη τρέχουσα · εγγραφή χάθηκε ⇒ καμία απόδοση', async () => {
    getSpy.mockResolvedValue({ exists: true, data: () => ({ ...STALE, thumbnailSourceRevision: 13 }) });
    await runDxfThumbnailRefresh({ fileId: 'file_1', revision: 13 });
    getSpy.mockResolvedValue({ exists: false, data: () => undefined });
    await runDxfThumbnailRefresh({ fileId: 'file_1', revision: 13 });
    expect(renderSpy).not.toHaveBeenCalled();
  });

  it('§3.15 — περιεχόμενο τρέχον, αλλά το επίπεδο έχει άλλη όψη από τη σφραγίδα ⇒ απόδοση', async () => {
    const record = { ...STALE, companyId: 'c1', thumbnailSourceRevision: 13 };
    getSpy.mockResolvedValue({ exists: true, data: () => record });
    levelDocs.splice(0, levelDocs.length, { id: 'lvl_1', data: () => ({ order: 0, bimRenderSettings: { drawingScale: 200 } }) });
    await runDxfThumbnailRefresh({ fileId: 'file_1', revision: 13, viewDigest: planViewOf(VIEW_200).digest });
    expect(renderSpy).toHaveBeenCalledWith({ fileId: 'file_1', record });
  });

  it('🔴 §3.15 — η όψη άλλαξε ξανά από την εργασία ⇒ καμία απόδοση (την αναλαμβάνει η νεότερη)', async () => {
    getSpy.mockResolvedValue({ exists: true, data: () => ({ ...STALE, companyId: 'c1', thumbnailSourceRevision: 13 }) });
    levelDocs.splice(0, levelDocs.length, { id: 'lvl_1', data: () => ({ order: 0, bimRenderSettings: { drawingScale: 200 } }) });
    await runDxfThumbnailRefresh({ fileId: 'file_1', revision: 13, viewDigest: DEFAULT_PLAN_VIEW_DIGEST });
    expect(renderSpy).not.toHaveBeenCalled();
  });

  it('σφάλμα απόδοσης ⇒ πετά (ξαναδοκιμάζει ο Cloud Tasks)', async () => {
    getSpy.mockResolvedValue({ exists: true, data: () => STALE });
    renderSpy.mockRejectedValue(new Error('boom'));
    await expect(runDxfThumbnailRefresh({ fileId: 'file_1', revision: 13 })).rejects.toThrow('boom');
  });
});
