/**
 * ADR-340 §3.13 Β Φάση 4 — η μετάβαση της κλίμακας υποβάθρου στο αρχείο. Βαθμονόμηση πρώτα · η παλιά κλίμακα μόνο χωρίς
 * αυτήν · PDF χωρίς μέγεθος σελίδας ⇒ ανεπιβεβαίωτο · διαφωνία ⇒ τίποτα · το αρχείο νικά · κανένα `transform` δεν αλλάζει ·
 * ιδεμποτικό.
 */

import type { FileMeasurementScale, PageMeasurementScale } from '@/lib/files/measurement-scale';
import type { PdfMeasureFacts } from '@/lib/files/pdf-page-measure-facts';
import type { CalibrationData } from '@/subapps/dxf-viewer/floorplan-background/providers/types';
import { planFileScaleMigration, type BackgroundDoc } from '../background-scale-migration';

const COMPANY = 'comp_1';

const CALIBRATION: CalibrationData = {
  method: 'two-point', pointA: { x: 100, y: 100 }, pointB: { x: 500, y: 100 }, realDistance: 4, unit: 'm',
  rotationDerived: false, calibratedAt: 1, calibratedBy: 'u1', sceneUnits: 'm',
};

/** 0,01 m/px (σκηνή σε m) × 1000 px = 10 m ανά πλάτος — η θέση που ήδη προβάλλει η βαθμονόμηση. */
function bg(id: string, extra: Record<string, unknown> = {}): BackgroundDoc {
  return {
    id,
    data: {
      companyId: COMPANY, fileId: 'file_1', providerId: 'image', naturalBounds: { width: 1000, height: 800 },
      transform: { translateX: 5, translateY: -3, scaleX: 0.01, scaleY: 0.01, rotation: 0 },
      calibration: CALIBRATION, locked: false, ...extra,
    },
  };
}

const IMAGE_FILE = { companyId: COMPANY, ext: 'png', contentType: 'image/png' };
const PDF_FILE = { companyId: COMPANY, ext: 'pdf', contentType: 'application/pdf' };
/** Σελίδα 500 × 400 pt ⇒ αναλογία 1,25, ίδια με το πλέγμα 1000 × 800 του υποβάθρου. */
const PDF_FACTS: PdfMeasureFacts = { pageWidthPt: 500, pageHeightPt: 400, embedded: [] };

function fileScale(metresPerSourceWidth: number): FileMeasurementScale {
  const page: PageMeasurementScale = {
    space: 'image', metresPerSourceWidth, sourceAspect: 1.25, evidence: { kind: 'preset', ratio: 50 },
    method: 'preset', calibratedBy: 'u1', calibratedAt: '2026-11-30T00:00:00.000Z',
  };
  return { revision: 3, pages: { '1': page } };
}

describe('planFileScaleMigration', () => {
  it('βαθμονόμηση viewer ⇒ γραφή με σημειακή απόδειξη, CAS στο τρέχον revision', () => {
    const { decision, issues } = planFileScaleMigration('file_1', IMAGE_FILE, [bg('bg_1')]);
    expect(issues).toEqual([]);
    expect(decision.kind).toBe('write');
    if (decision.kind !== 'write') return;
    expect(decision.from).toMatchObject({ backgroundId: 'bg_1', source: 'viewer-calibration' });
    expect(decision.command).toMatchObject({ op: 'set', page: 1, expectedRevision: 0 });
    expect(decision.command.scale.metresPerSourceWidth).toBeCloseTo(10, 9);
    expect(decision.command.scale.evidence.kind).toBe('two-point');
  });

  it('μόνο η παλιά κλίμακα (pixel) ⇒ `migrated` με το υπόβαθρο και την αρχική τιμή', () => {
    const legacy = bg('bg_1', { calibration: null, scale: { unitsPerMeter: 100, sourceUnit: 'pixel' } });
    const { decision } = planFileScaleMigration('file_1', IMAGE_FILE, [legacy]);
    expect(decision.kind === 'write' && decision.command.scale).toMatchObject({
      space: 'image', metresPerSourceWidth: 10, sourceAspect: 1.25,
      evidence: { kind: 'migrated', backgroundId: 'bg_1', unitsPerMeter: 100 },
    });
  });

  it('παλιά κλίμακα σε άλλη μονάδα (DXF) ⇒ δεν μεταφέρεται, αναφέρεται', () => {
    const legacy = bg('bg_1', { calibration: null, scale: { unitsPerMeter: 1000, sourceUnit: 'mm' } });
    const plan = planFileScaleMigration('file_1', IMAGE_FILE, [legacy]);
    expect(plan.decision).toEqual({ kind: 'none' });
    expect(plan.issues).toEqual([{ backgroundId: 'bg_1', reason: 'legacy-not-pixel' }]);
  });

  it('η βαθμονόμηση νικά την παλιά κλίμακα που διαφωνεί — η διαφωνία αναφέρεται', () => {
    const both = bg('bg_1', { scale: { unitsPerMeter: 50, sourceUnit: 'pixel' } });
    const plan = planFileScaleMigration('file_1', IMAGE_FILE, [both]);
    expect(plan.decision.kind === 'write' && plan.decision.from.source).toBe('viewer-calibration');
    expect(plan.issues).toEqual([{ backgroundId: 'bg_1', reason: 'legacy-disagrees-with-calibration' }]);
  });

  it('PDF χωρίς μέγεθος σελίδας (ούτε manifest ούτε bytes) ⇒ ανεπιβεβαίωτο, καμία γραφή', () => {
    const plan = planFileScaleMigration('file_1', PDF_FILE, [bg('bg_1', { providerId: 'pdf-page' })]);
    expect(plan.decision).toEqual({ kind: 'none' });
    expect(plan.issues).toEqual([{ backgroundId: 'bg_1', reason: 'pdf-unverified' }]);
  });

  it('PDF με μέγεθος σελίδας από τα bytes ⇒ γραφή · άλλη αναλογία ⇒ όριο [Α], καμία γραφή', () => {
    const pdfBg = [bg('bg_1', { providerId: 'pdf-page' })];
    expect(planFileScaleMigration('file_1', PDF_FILE, pdfBg, PDF_FACTS).decision.kind).toBe('write');
    const other = planFileScaleMigration('file_1', PDF_FILE, pdfBg, { ...PDF_FACTS, pageHeightPt: 700 });
    expect(other.issues).toEqual([{ backgroundId: 'bg_1', reason: 'pdf-aspect-mismatch' }]);
    expect(other.decision).toEqual({ kind: 'none' });
  });

  it('το manifest της εικόνας δημοσίευσης αρκεί — χωρίς ανάγνωση bytes', () => {
    const file = { ...PDF_FILE, publishRaster: { status: 'ready', pageSizePt: { width: 500, height: 400 } } };
    expect(planFileScaleMigration('file_1', file, [bg('bg_1', { providerId: 'pdf-page' })]).decision.kind).toBe('write');
  });

  it('υπόβαθρα του ίδιου αρχείου που διαφωνούν ⇒ καμία μαντεψιά', () => {
    const a = bg('bg_a', { calibration: null, scale: { unitsPerMeter: 100, sourceUnit: 'pixel' } });
    const b = bg('bg_b', { calibration: null, scale: { unitsPerMeter: 50, sourceUnit: 'pixel' } });
    const { decision } = planFileScaleMigration('file_1', IMAGE_FILE, [a, b]);
    expect(decision).toEqual({ kind: 'skip', reason: 'candidates-disagree', backgroundIds: ['bg_a', 'bg_b'] });
  });

  it('το αρχείο έχει ήδη ίδια κλίμακα ⇒ τίποτα (ιδεμποτικό)', () => {
    const file = { ...IMAGE_FILE, measurementScale: fileScale(10) };
    expect(planFileScaleMigration('file_1', file, [bg('bg_1')]).decision).toEqual({ kind: 'agrees' });
  });

  it('το αρχείο έχει ήδη άλλη κλίμακα ⇒ νικά το αρχείο, το υπόβαθρο αναφέρεται', () => {
    const file = { ...IMAGE_FILE, measurementScale: fileScale(20) };
    const { decision } = planFileScaleMigration('file_1', file, [bg('bg_1')]);
    expect(decision.kind).toBe('kept-file');
  });

  it('κλίμακα που θα μετακινούσε άλλο βαθμονομημένο υπόβαθρο ⇒ καμία γραφή (κανένα transform δεν αλλάζει)', () => {
    // 0,5% απόκλιση: «ίδια κλίμακα» για τη σύγκριση (κάτω από 1%), αλλά η γραφή θα ξανατοποθετούσε το δεύτερο.
    const near = bg('bg_near', { transform: { translateX: 5, translateY: -3, scaleX: 0.01005, scaleY: 0.01005, rotation: 0 } });
    const { decision } = planFileScaleMigration('file_1', IMAGE_FILE, [bg('bg_1'), near]);
    expect(decision).toEqual({ kind: 'skip', reason: 'would-move-backgrounds', backgroundIds: ['bg_near'] });
  });

  it('δύο βαθμονομημένα υπόβαθρα με άλλη κλίμακα ⇒ διαφωνία, καμία γραφή', () => {
    const far = bg('bg_far', { transform: { translateX: 0, translateY: 0, scaleX: 0.02, scaleY: 0.02, rotation: 0 } });
    const { decision } = planFileScaleMigration('file_1', IMAGE_FILE, [bg('bg_1'), far]);
    expect(decision).toEqual({ kind: 'skip', reason: 'candidates-disagree', backgroundIds: ['bg_1', 'bg_far'] });
  });

  it('υπόβαθρο άλλου ενοικιαστή ⇒ δεν μετρά, αναφέρεται', () => {
    const plan = planFileScaleMigration('file_1', IMAGE_FILE, [bg('bg_x', { companyId: 'comp_other' })]);
    expect(plan.decision).toEqual({ kind: 'none' });
    expect(plan.issues).toEqual([{ backgroundId: 'bg_x', reason: 'foreign-tenant' }]);
  });

  it('διαγραμμένο ή μη μετρήσιμο αρχείο ⇒ δεν μεταφέρεται', () => {
    expect(planFileScaleMigration('file_1', undefined, [bg('bg_1')]).decision).toMatchObject({ kind: 'skip', reason: 'file-missing' });
    expect(planFileScaleMigration('file_1', { ...IMAGE_FILE, ext: 'dxf', contentType: 'application/dxf' }, [bg('bg_1')]).decision)
      .toMatchObject({ kind: 'skip', reason: 'not-measurable' });
  });
});
