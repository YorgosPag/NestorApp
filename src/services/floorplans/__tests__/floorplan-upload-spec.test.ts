/**
 * @jest-environment node
 */
/**
 * 🧭 Η ΑΓΚΥΡΑ ΤΗΣ ΜΙΑΣ ΑΠΟΦΑΣΗΣ ΑΝΕΒΑΣΜΑΤΟΣ + ΤΗΣ ΑΙΤΗΣΗΣ ΕΠΕΞΕΡΓΑΣΙΑΣ (ADR-922 §3.11 · ADR-202).
 *
 * Μεταλλάξεις που πρέπει να πιάσει:
 * - Μ1: η σκηνή κερδίζει το πρωτότυπο (ο όροφος ξαναγυρνά στο JSON — ρίζα του `file_dfd2582b`).
 * - Μ2: το DXF ανεβαίνει ασυμπίεστο · ή το PDF συμπιέζεται.
 * - Μ3: λάθος `ext`/`contentType` (π.χ. `ext` της σκηνής = όνομα του DXF).
 * - Μ4: «τίποτα» δεν δίνει `null` (ανέβασμα κενού).
 * - Μ5: δεν ζητείται επεξεργασία για πρωτότυπο DXF/PDF · ή ζητείται για σκηνή/PNG.
 */

const requestFloorplanProcessing = jest.fn();
jest.mock('@/services/floorplans/floorplan-processing-mutation-gateway', () => ({
  requestFloorplanProcessing: (fileId: string) => requestFloorplanProcessing(fileId),
}));
jest.mock('@/lib/firebase', () => ({ storage: {} }));
jest.mock('firebase/storage', () => ({
  ref: jest.fn(() => ({})),
  uploadBytes: jest.fn(async () => ({ ref: {} })),
  getDownloadURL: jest.fn(async () => 'https://storage.test/file'),
}));
jest.mock('@/services/file-record.service', () => ({
  FileRecordService: {
    createPendingFileRecord: jest.fn(async () => ({ fileId: 'file_1', storagePath: 'companies/c1/files/file_1' })),
    finalizeFileRecord: jest.fn(async () => undefined),
  },
}));

import type { SceneModel } from '@/subapps/dxf-viewer/types/scene';
import {
  FloorplanSaveOrchestrator,
  resolveFloorplanUpload,
  type FloorplanPayload,
} from '../floorplan-save-orchestrator';

const scene = { entities: [], layersById: {} } as unknown as SceneModel;
const dxf = (type = '') => new File(['0\nSECTION\n'], 'Ισόγειο.dxf', { type });
const pdf = () => new File(['%PDF-1.7'], 'plan.PDF', { type: 'application/pdf' });

describe('resolveFloorplanUpload — η ΜΙΑ απόφαση «τι ανεβαίνει»', () => {
  it('Μ1/Μ2: το πρωτότυπο DXF κερδίζει τη σκηνή και ανεβαίνει gzip', () => {
    const file = dxf();
    const spec = resolveFloorplanUpload({ originalFile: file, scene });
    expect(spec).toEqual({
      ext: 'dxf',
      contentType: 'application/dxf',
      payload: { kind: 'raw-file', file, compress: true },
    });
  });

  it('Μ3: ο τύπος του browser κερδίζει τον προεπιλεγμένο', () => {
    expect(resolveFloorplanUpload({ originalFile: dxf('image/vnd.dxf') })?.contentType).toBe('image/vnd.dxf');
  });

  it('Μ2/Μ3: PDF — κατάληξη σε πεζά, ασυμπίεστο', () => {
    const file = pdf();
    expect(resolveFloorplanUpload({ originalFile: file })).toEqual({
      ext: 'pdf',
      contentType: 'application/pdf',
      payload: { kind: 'raw-file', file, compress: false },
    });
  });

  it('Μ3: χωρίς πρωτότυπο η σκηνή γίνεται gzip-json με ext json', () => {
    expect(resolveFloorplanUpload({ scene })).toEqual({
      ext: 'json',
      contentType: 'application/json',
      payload: { kind: 'gzip-json', data: scene },
    });
  });

  it('Μ4: τίποτα ⇒ null', () => {
    expect(resolveFloorplanUpload({})).toBeNull();
    expect(resolveFloorplanUpload({ scene: null })).toBeNull();
  });
});

describe('FloorplanSaveOrchestrator.save — Step 5: αίτηση επεξεργασίας (μοντέλο APS)', () => {
  beforeEach(() => requestFloorplanProcessing.mockClear());

  const save = (ext: string, payload: FloorplanPayload) =>
    FloorplanSaveOrchestrator.save({
      companyId: 'c1',
      entityType: 'floor',
      entityId: 'floor_1',
      purpose: 'floor-floorplan',
      entityLabel: 'Όροφος 0',
      createdBy: 'u1',
      originalFilename: `plan.${ext}`,
      contentType: 'application/octet-stream',
      ext,
      payload,
    });

  it.each([
    ['dxf', () => ({ kind: 'raw-file', file: dxf(), compress: true }) as FloorplanPayload],
    ['pdf', () => ({ kind: 'raw-file', file: pdf(), compress: false }) as FloorplanPayload],
  ])('Μ5: πρωτότυπο %s ⇒ ζητείται επεξεργασία για το νέο αρχείο', async (ext, payloadOf) => {
    await save(ext, payloadOf());
    expect(requestFloorplanProcessing).toHaveBeenCalledTimes(1);
    expect(requestFloorplanProcessing).toHaveBeenCalledWith('file_1');
  });

  it('Μ5: σκηνή gzip-json ⇒ καμία αίτηση (δεν υπάρχει παράγωγο να φτιαχτεί)', async () => {
    await save('json', { kind: 'gzip-json', data: scene });
    expect(requestFloorplanProcessing).not.toHaveBeenCalled();
  });

  it('Μ5: σκηνή με ετικέτα DXF (η ρίζα του `file_dfd2582b`) ⇒ καμία αίτηση — κρίνει το payload, όχι το ext', async () => {
    await save('dxf', { kind: 'gzip-json', data: scene });
    expect(requestFloorplanProcessing).not.toHaveBeenCalled();
  });

  it('Μ5: εικόνα PNG ⇒ καμία αίτηση', async () => {
    await save('png', { kind: 'raw-file', file: new File(['x'], 'plan.png', { type: 'image/png' }) });
    expect(requestFloorplanProcessing).not.toHaveBeenCalled();
  });
});
