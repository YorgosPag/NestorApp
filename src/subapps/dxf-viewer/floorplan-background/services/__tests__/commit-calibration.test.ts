/**
 * ADR-929 Φ5.2γ — η μία πράξη εγγραφής βαθμονόμησης και η ουρά που μοιράζεται με το autosave.
 *
 * Κλειδώνει: αισιόδοξη εφαρμογή → υιοθέτηση της απάντησης του server · `oldTransform` = ό,τι ΞΕΡΕΙ ο server
 * (ποτέ η αισιόδοξη θέση) · 409 ⇒ θέση του server · άλλο σφάλμα ⇒ επαναφορά · σειριακή ουρά ανά όροφο ·
 * όσο εκκρεμεί βαθμονόμηση το autosave στέλνει τη δεσμευμένη θέση · (ADR-340 §3.13 Β) η κλίμακα του ΑΡΧΕΙΟΥ της
 * απάντησης γίνεται η αλήθεια του store, και η αναίρεση στέλνει την προηγούμενη κλίμακα με CAS στη ΔΕΣΜΕΥΜΕΝΗ αναθεώρηση.
 */

const mockPatchCalibration = jest.fn();
const mockPatchUncalibrate = jest.fn();
const mockGetByFloor = jest.fn();

jest.mock('../floorplan-background-api-client', () => ({
  FloorplanBackgroundApiClient: {
    patchCalibration: (...args: unknown[]) => mockPatchCalibration(...args),
    patchUncalibrate: (...args: unknown[]) => mockPatchUncalibrate(...args),
    getByFloor: (...args: unknown[]) => mockGetByFloor(...args),
  },
}));

import { ApiClientError } from '@/lib/api/api-client-types';
import type { FileMeasurementScale } from '@/lib/files/measurement-scale';
import { commitCalibration, commitPlacement } from '../commit-calibration';
import {
  enqueueBackgroundWrite,
  getCommittedBackground,
  setCalibrationPending,
  setCommittedBackground,
  snapshotOf,
  transformForAutosave,
} from '../background-write-ledger';
import { getFloorFileMeasurementScale, useFloorplanBackgroundStore } from '../../stores/floorplanBackgroundStore';
import { seedFloorBackground, testFloorplanBackground } from '../../testing/background-fixture';
import {
  CALIBRATION_STALE_ERROR_CODE,
  type BackgroundTransform,
  type CalibrationData,
  type FloorplanBackground,
} from '../../providers/types';

const FLOOR = 'flr_1';
const OLD: BackgroundTransform = { translateX: 0, translateY: 0, scaleX: 1, scaleY: 1, rotation: 0 };
const NEW: BackgroundTransform = { translateX: 5, translateY: -3, scaleX: 0.025, scaleY: 0.025, rotation: 0 };
const CALIBRATION: CalibrationData = {
  method: 'two-point', pointA: { x: 0, y: 0 }, pointB: { x: 0, y: 412 }, realDistance: 10.3, unit: 'm',
  rotationDerived: false, calibratedAt: 1, calibratedBy: '', sceneUnits: 'm',
};

/** Η κλίμακα του αρχείου όπως την έστειλε ο server. */
const FILE_SCALE: FileMeasurementScale = {
  revision: 3,
  pages: { 1: {
    space: 'image', metresPerSourceWidth: 20, sourceAspect: 1.25, evidence: { kind: 'preset', ratio: 100 },
    method: 'preset', calibratedBy: 'u', calibratedAt: '2026-11-30T00:00:00.000Z',
  } },
};
const NO_REMAP = { overlaysRemapped: 0, overlaysSkipped: 0 };

function background(transform: BackgroundTransform, calibration: CalibrationData | null): FloorplanBackground {
  return testFloorplanBackground({ id: 'bg_1', floorId: FLOOR, transform, calibration });
}

function seed(bg: FloorplanBackground, fileScale: FileMeasurementScale | null = null): void {
  seedFloorBackground(bg, fileScale);
  setCommittedBackground(FLOOR, snapshotOf(bg));
}

const current = () => useFloorplanBackgroundStore.getState().floors[FLOOR]?.background;

beforeEach(() => {
  mockPatchCalibration.mockReset();
  mockPatchUncalibrate.mockReset();
  mockGetByFloor.mockReset();
  seed(background(OLD, null));
});

describe('commitCalibration', () => {
  it('επιτυχία ⇒ η απάντηση του server γίνεται η αλήθεια (store + δεσμευμένο + κλίμακα αρχείου)', async () => {
    const saved = { ...background(NEW, { ...CALIBRATION, calibratedBy: 'user_real' }), updatedBy: 'user_real' };
    mockPatchCalibration.mockResolvedValue({ background: saved, remap: { overlaysRemapped: 2, overlaysSkipped: 0 }, fileScale: FILE_SCALE });
    const result = await commitCalibration(FLOOR, NEW, CALIBRATION);
    expect(result).toEqual({ status: 'saved', overlaysSkipped: 0 });
    expect(mockPatchCalibration).toHaveBeenCalledWith('bg_1', { oldTransform: OLD, newTransform: NEW, calibration: CALIBRATION });
    expect(current()?.calibration?.calibratedBy).toBe('user_real');
    expect(getCommittedBackground(FLOOR)?.transform).toEqual(NEW);
    expect(getFloorFileMeasurementScale(FLOOR)).toEqual(FILE_SCALE);
  });

  it('🔴 άλλο σφάλμα ⇒ επαναφορά της προηγούμενης θέσης και χωρίς βαθμονόμηση', async () => {
    mockPatchCalibration.mockRejectedValue(new ApiClientError('boom', 500, 'HTTP_500'));
    const result = await commitCalibration(FLOOR, NEW, CALIBRATION);
    expect(result.status).toBe('failed');
    expect(current()?.transform).toEqual(OLD);
    expect(current()?.calibration).toBeNull();
  });

  it('409 CALIBRATION_STALE ⇒ υιοθετείται η θέση που έχει ο server', async () => {
    const elsewhere = { ...OLD, translateX: 77 };
    mockPatchCalibration.mockRejectedValue(new ApiClientError('stale', 409, CALIBRATION_STALE_ERROR_CODE));
    mockGetByFloor.mockResolvedValue({ background: background(elsewhere, null), fileRecord: null });
    const result = await commitCalibration(FLOOR, NEW, CALIBRATION);
    expect(result.status).toBe('conflict');
    expect(current()?.transform).toEqual(elsewhere);
    expect(getCommittedBackground(FLOOR)?.transform).toEqual(elsewhere);
  });

  it('το oldTransform είναι ό,τι ΞΕΡΕΙ ο server, ακόμα κι αν το store έχει ήδη άλλη (αισιόδοξη) θέση', async () => {
    useFloorplanBackgroundStore.getState().setTransform(FLOOR, { translateX: 999 });
    mockPatchCalibration.mockResolvedValue({ background: background(NEW, CALIBRATION), remap: NO_REMAP, fileScale: FILE_SCALE });
    await commitCalibration(FLOOR, NEW, CALIBRATION);
    expect(mockPatchCalibration.mock.calls[0][1].oldTransform).toEqual(OLD);
  });
});

describe('commitPlacement — αναίρεση πρώτης βαθμονόμησης (ΚΕΝΟ Β)', () => {
  const AFTER: FileMeasurementScale = { ...FILE_SCALE, revision: 4 };

  it('στέλνει την ΠΡΟΗΓΟΥΜΕΝΗ κλίμακα του αρχείου, με CAS στη δεσμευμένη αναθεώρηση (όχι στην αισιόδοξη)', async () => {
    seed(background(NEW, CALIBRATION), AFTER);
    mockPatchUncalibrate.mockResolvedValue({ background: background(OLD, null), remap: NO_REMAP, fileScale: FILE_SCALE });
    const result = await commitPlacement({ floorId: FLOOR, transform: OLD, calibration: null, fileScale: FILE_SCALE });
    expect(result.status).toBe('saved');
    const sent = mockPatchUncalibrate.mock.calls[0][1];
    expect(sent.fileScale.expectedRevision).toBe(4);
    expect(sent.fileScale.restore).toEqual({ space: 'image', metresPerSourceWidth: 20, sourceAspect: 1.25, evidence: { kind: 'preset', ratio: 100 } });
    expect(getFloorFileMeasurementScale(FLOOR)).toEqual(FILE_SCALE);
  });

  it('το αρχείο δεν είχε κλίμακα ⇒ `restore: null` (ο server την καθαρίζει)', async () => {
    seed(background(NEW, CALIBRATION), AFTER);
    mockPatchUncalibrate.mockResolvedValue({ background: background(OLD, null), remap: NO_REMAP, fileScale: null });
    await commitPlacement({ floorId: FLOOR, transform: OLD, calibration: null, fileScale: null });
    expect(mockPatchUncalibrate.mock.calls[0][1].fileScale).toEqual({ expectedRevision: 4, restore: null });
    expect(getFloorFileMeasurementScale(FLOOR)).toBeNull();
  });

  it('409 FILE_SCALE_CONFLICT (κάποιος δήλωσε κλίμακα στο μεταξύ) ⇒ υιοθετείται ο server, ποτέ η δική μας εκδοχή', async () => {
    const elsewhere: FileMeasurementScale = { ...FILE_SCALE, revision: 9 };
    seed(background(NEW, CALIBRATION), AFTER);
    mockPatchUncalibrate.mockRejectedValue(new ApiClientError('conflict', 409, 'FILE_SCALE_CONFLICT'));
    mockGetByFloor.mockResolvedValue({ background: background(NEW, CALIBRATION), fileRecord: { id: 'f', downloadUrl: null, measurementScale: elsewhere } });
    const result = await commitPlacement({ floorId: FLOOR, transform: OLD, calibration: null, fileScale: FILE_SCALE });
    expect(result.status).toBe('conflict');
    expect(current()?.calibration).toEqual(CALIBRATION);
    expect(getFloorFileMeasurementScale(FLOOR)).toEqual(elsewhere);
  });
});

describe('background-write-ledger', () => {
  it('οι εγγραφές ενός ορόφου εκτελούνται με τη σειρά, και μια αποτυχία δεν σταματά την ουρά', async () => {
    const order: string[] = [];
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => { release = r; });
    const first = enqueueBackgroundWrite(FLOOR, async () => { await gate; order.push('a'); });
    const failing = enqueueBackgroundWrite(FLOOR, async () => { order.push('b'); throw new Error('x'); });
    const third = enqueueBackgroundWrite(FLOOR, async () => { order.push('c'); });
    release();
    await first;
    await expect(failing).rejects.toThrow('x');
    await third;
    expect(order).toEqual(['a', 'b', 'c']);
  });

  it('όσο εκκρεμεί βαθμονόμηση, το autosave στέλνει τη δεσμευμένη θέση — όχι την αισιόδοξη', () => {
    setCalibrationPending(FLOOR, true);
    expect(transformForAutosave(FLOOR, NEW)).toEqual(OLD);
    setCalibrationPending(FLOOR, false);
    expect(transformForAutosave(FLOOR, NEW)).toEqual(NEW);
  });
});
