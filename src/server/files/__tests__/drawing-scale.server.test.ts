/**
 * ⚓ ADR-340 §3.13 Β — ο ενορχηστρωτής κλίμακας σχεδίου: αρχείο + υπόβαθρα + overlays σε ΜΙΑ συναλλαγή.
 *
 * 🔴 Οι άγκυρες που μετρούν:
 *   - νέα κλίμακα ⇒ γράφονται ΜΑΖΙ το αρχείο, η νέα θέση του υποβάθρου και η γεωμετρία των overlays·
 *   - κλειδωμένο υπόβαθρο ⇒ ΚΑΜΙΑ εγγραφή (ούτε το αρχείο) — ποτέ «η κλίμακα άλλαξε, το σχέδιο δεν ακολούθησε»·
 *   - πάνω από το όριο της συναλλαγής ⇒ ΚΑΜΙΑ εγγραφή, ποτέ μισή μεταφορά·
 *   - σύγκρουση `revision` ⇒ ΚΑΜΙΑ εγγραφή και ΚΑΜΙΑ ανάγνωση υποβάθρων.
 */

import type { Firestore as AdminFirestore } from 'firebase-admin/firestore';

jest.mock('server-only', () => ({}));
const mockRecordFileAudit = jest.fn(async () => 'audit_1');
jest.mock('@/services/file-audit-admin.service', () => ({
  recordFileAudit: (...args: unknown[]) => mockRecordFileAudit(...(args as [])),
}));

import type { MeasurementScaleCommand, PageScaleInput } from '@/lib/files/measurement-scale';
import type { CalibrationData } from '@/subapps/dxf-viewer/floorplan-background/providers/types';
import { CalibrationStaleError } from '@/services/floorplan-background/background-ownership';
import { applyDrawingScale, applyPlacementScale } from '../drawing-scale.server';
import type { DrawingScaleOrigin } from '../drawing-scale-origin';

const NOW = '2026-11-30T10:00:00.000Z';
const CALIBRATION: CalibrationData = {
  method: 'two-point', pointA: { x: 100, y: 100 }, pointB: { x: 500, y: 100 }, realDistance: 4, unit: 'm',
  rotationDerived: false, calibratedAt: 1, calibratedBy: 'u1', sceneUnits: 'm',
};
const FILE = { ext: 'png', contentType: 'image/png', companyId: 'comp_1' };

function background(extra: Record<string, unknown> = {}) {
  return {
    providerId: 'image', naturalBounds: { width: 1000, height: 800 },
    transform: { translateX: 5, translateY: -3, scaleX: 0.01, scaleY: 0.01, rotation: 0 },
    calibration: CALIBRATION, locked: false, ...extra,
  };
}

interface Fake { readonly db: AdminFirestore; readonly updates: Array<{ path: string; patch: Record<string, unknown> }>; readonly reads: string[] }

function fakeDb(bg: Record<string, unknown>, overlayCount = 1): Fake {
  const updates: Fake['updates'] = [];
  const reads: string[] = [];
  const doc = (path: string, data: Record<string, unknown>) => ({ id: path.split('/')[1], ref: { path }, data: () => data });
  const overlays = Array.from({ length: overlayCount }, (_, i) =>
    doc(`floorplan_overlays/ov_${i}`, { geometry: { type: 'polygon', vertices: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }] } }));
  const collection = (name: string) => ({
    doc: (id: string) => ({ path: `${name}/${id}` }),
    where: () => ({ where: () => ({ query: name }) }),
  });
  const get = async (target: { path?: string; query?: string }) => {
    reads.push(target.path ?? `query:${target.query}`);
    // Η αφετηρία του viewer διαβάζεται κατά διαδρομή (ADR-340 §3.13 Β ΚΕΝΟ Α)· το αρχείο επίσης.
    if (target.path?.startsWith('floorplan_backgrounds/')) {
      return { exists: true, data: () => ({ ...bg, companyId: 'comp_1', fileId: 'file_1' }) };
    }
    if (target.path !== undefined) return { exists: true, data: () => FILE };
    if (target.query === 'floorplan_backgrounds') return { docs: [doc('floorplan_backgrounds/bg_1', bg)] };
    return { docs: overlays };
  };
  const update = (ref: { path: string }, patch: Record<string, unknown>) => void updates.push({ path: ref.path, patch });
  const db = { collection, runTransaction: async <T>(body: (tx: unknown) => Promise<T>) => body({ get, update }) };
  return { db: db as unknown as AdminFirestore, updates, reads };
}

const SCALE: PageScaleInput = { space: 'image', metresPerSourceWidth: 20, sourceAspect: 1.25, evidence: { kind: 'preset', ratio: 100 } };
const SET: MeasurementScaleCommand = { op: 'set', page: 1, expectedRevision: 0, scale: SCALE };
const input = (command: MeasurementScaleCommand = SET) =>
  ({ custody: 'company' as const, fileId: 'file_1', uid: 'u1', command });

beforeEach(() => mockRecordFileAudit.mockClear());

describe('applyDrawingScale', () => {
  it('νέα κλίμακα ⇒ αρχείο + θέση υποβάθρου + overlays στην ΙΔΙΑ συναλλαγή, και ιστορικό με τα μετρημένα', async () => {
    const fake = fakeDb(background());
    const outcome = await applyDrawingScale(fake.db, input(), () => NOW);
    expect(outcome).toMatchObject({ kind: 'written', followed: { backgrounds: 1, overlaysRemapped: 1, overlaysSkipped: 0 } });
    expect(fake.updates.map((u) => u.path).sort()).toEqual(['files/file_1', 'floorplan_backgrounds/bg_1', 'floorplan_overlays/ov_0'].sort());
    const bg = fake.updates.find((u) => u.path === 'floorplan_backgrounds/bg_1')!;
    expect((bg.patch.transform as { scaleX: number }).scaleX).toBeCloseTo(0.02, 12);
    expect(mockRecordFileAudit).toHaveBeenCalledWith(expect.objectContaining({
      metadata: expect.objectContaining({ backgroundsFollowed: 1, overlaysRemapped: 1 }),
    }));
  });

  it('κλειδωμένο υπόβαθρο ⇒ ΚΑΜΙΑ εγγραφή, ούτε στο αρχείο', async () => {
    const fake = fakeDb(background({ locked: true }));
    const outcome = await applyDrawingScale(fake.db, input(), () => NOW);
    expect(outcome).toEqual({ kind: 'blocked', reason: 'background-locked', backgroundIds: ['bg_1'] });
    expect(fake.updates).toEqual([]);
    expect(mockRecordFileAudit).not.toHaveBeenCalled();
  });

  it('πάνω από το όριο της συναλλαγής ⇒ ΚΑΜΙΑ εγγραφή (ποτέ μισή μεταφορά)', async () => {
    const fake = fakeDb(background(), 499);
    const outcome = await applyDrawingScale(fake.db, input(), () => NOW);
    expect(outcome).toEqual({ kind: 'blocked', reason: 'too-many-overlays', operations: 501 });
    expect(fake.updates).toEqual([]);
  });

  it('σύγκρουση `revision` ⇒ ΚΑΜΙΑ εγγραφή και καμία ανάγνωση υποβάθρων', async () => {
    const fake = fakeDb(background());
    const outcome = await applyDrawingScale(fake.db, input({ ...SET, expectedRevision: 7 }), () => NOW);
    expect(outcome.kind).toBe('conflict');
    expect(fake.updates).toEqual([]);
    expect(fake.reads).toEqual(['files/file_1']);
  });

  it('υπόβαθρο χωρίς βαθμονόμηση ⇒ γράφεται μόνο το αρχείο', async () => {
    const fake = fakeDb(background({ calibration: null }));
    const outcome = await applyDrawingScale(fake.db, input(), () => NOW);
    expect(outcome).toMatchObject({ kind: 'written', followed: { backgrounds: 0 } });
    expect(fake.updates.map((u) => u.path)).toEqual(['files/file_1']);
  });
});

describe('applyPlacementScale — η βαθμονόμηση του viewer ως ΜΙΑ πράξη (ΚΕΝΟ Α · ΚΕΝΟ Β)', () => {
  const OLD = { translateX: 5, translateY: -3, scaleX: 0.01, scaleY: 0.01, rotation: 0 };
  const NEW = { translateX: 7, translateY: -1, scaleX: 0.02, scaleY: 0.02, rotation: 0 };
  const calibrate = (extra: Partial<CalibrationData> = {}): DrawingScaleOrigin =>
    ({ backgroundId: 'bg_1', oldTransform: OLD, newTransform: NEW, calibration: { ...CALIBRATION, ...extra } });
  const run = (fake: Fake, origin: DrawingScaleOrigin) =>
    applyPlacementScale(fake.db, { companyId: 'comp_1', uid: 'u_real', origin }, () => NOW);

  it('θέση + βαθμονόμηση + overlays + κλίμακα αρχείου στην ΙΔΙΑ συναλλαγή, η κλίμακα ΠΑΡΑΓΕΤΑΙ από τη νέα θέση', async () => {
    const fake = fakeDb(background());
    const outcome = await run(fake, calibrate());
    expect(outcome).toMatchObject({ kind: 'written', fileId: 'file_1', followed: { backgrounds: 1, overlaysRemapped: 1 } });
    expect(fake.updates.map((u) => u.path).sort()).toEqual(['files/file_1', 'floorplan_backgrounds/bg_1', 'floorplan_overlays/ov_0'].sort());
    const bg = fake.updates.find((u) => u.path === 'floorplan_backgrounds/bg_1')!;
    expect(bg.patch.transform).toEqual(NEW);
    // `calibratedBy` από την ταυτότητα του αιτήματος, ποτέ του πελάτη.
    expect((bg.patch.calibration as { calibratedBy: string }).calibratedBy).toBe('u_real');
    // 0,02 m/pixel (σκηνή σε m) × 1000 pixel πλάτους = 20 m ανά πλάτος πηγής.
    const written = outcome.kind === 'written' ? outcome.measurementScale : null;
    expect(written?.pages['1']?.metresPerSourceWidth).toBeCloseTo(20, 9);
    expect(mockRecordFileAudit).toHaveBeenCalledTimes(1);
  });

  it('🔴 άλλη θέση στον server ⇒ CALIBRATION_STALE και ΚΑΜΙΑ εγγραφή (ούτε στο αρχείο)', async () => {
    const fake = fakeDb(background({ transform: { ...OLD, translateX: 99 } }));
    await expect(run(fake, calibrate())).rejects.toBeInstanceOf(CalibrationStaleError);
    expect(fake.updates).toEqual([]);
  });

  it('🔴 σημείο αναφοράς εκτός σχεδίου ⇒ not-measurable και ΚΑΜΙΑ εγγραφή (Δ2: ποτέ μετρικός ισχυρισμός χωρίς κλίμακα)', async () => {
    const fake = fakeDb(background());
    const outcome = await run(fake, calibrate({ pointB: { x: 1500, y: 100 } }));
    expect(outcome).toEqual({ kind: 'not-measurable' });
    expect(fake.updates).toEqual([]);
    expect(mockRecordFileAudit).not.toHaveBeenCalled();
  });

  it('αναίρεση με άλλη αναθεώρηση αρχείου ⇒ conflict και ΚΑΜΙΑ εγγραφή (δεν σβήνει ξένη δήλωση)', async () => {
    const fake = fakeDb(background());
    const outcome = await run(fake, {
      backgroundId: 'bg_1', oldTransform: OLD, newTransform: NEW, calibration: null, restore: { expectedRevision: 5, page: null },
    });
    expect(outcome.kind).toBe('conflict');
    expect(fake.updates).toEqual([]);
  });

  it('αναίρεση πρώτης βαθμονόμησης ⇒ η αφετηρία χάνει τη βαθμονόμηση ΚΑΙ η κλίμακα του αρχείου επανέρχεται', async () => {
    const fake = fakeDb(background());
    const outcome = await run(fake, {
      backgroundId: 'bg_1', oldTransform: OLD, newTransform: NEW, calibration: null,
      restore: { expectedRevision: 0, page: SCALE },
    });
    expect(outcome.kind).toBe('written');
    const bg = fake.updates.find((u) => u.path === 'floorplan_backgrounds/bg_1')!;
    expect(bg.patch.calibration).toBeNull();
    expect(fake.updates.some((u) => u.path === 'files/file_1')).toBe(true);
  });
});
