/**
 * ADR-929 Δ4 · ADR-340 §3.13 Β — μία απάντηση για «μέτρα ανά pixel», με την πηγή της: η βαθμονόμηση του viewer (η
 * τοποθέτηση) ή η κλίμακα του ΑΡΧΕΙΟΥ — και για PDF (το παλιό όριο [Α] έκλεισε), με έλεγχο αναλογίας.
 */

import { describe, it, expect } from '@jest/globals';
import { resolveRasterPixelScale, type RasterFileScale, type RasterScaleInput } from '../raster-pixel-scale';
import type { CalibrationData } from '../../providers/types';

const CALIBRATION: CalibrationData = {
  method: 'two-point',
  pointA: { x: 0, y: 0 },
  pointB: { x: 100, y: 0 },
  realDistance: 5,
  unit: 'm',
  rotationDerived: false,
  calibratedAt: 0,
  calibratedBy: '',
};

const base: RasterScaleInput = {
  providerId: 'image',
  naturalBounds: { width: 1000, height: 800 },
  transform: { translateX: 0, translateY: 0, scaleX: 1, scaleY: 1, rotation: 0 },
  calibration: null,
};

/** 25 m ανά πλάτος πηγής, ίδια αναλογία με το υπόβαθρο (1000×800) ⇒ 0,025 m/pixel. */
const IMAGE_SCALE: NonNullable<RasterFileScale> = { space: 'image', metresPerSourceWidth: 25, sourceAspect: 1.25 };

describe('resolveRasterPixelScale', () => {
  it('βαθμονόμηση viewer: |scale| χιλιοστά σκηνής ανά pixel ⇒ μέτρα', () => {
    const r = resolveRasterPixelScale({
      ...base,
      calibration: CALIBRATION,
      transform: { ...base.transform, scaleX: 12.5, scaleY: 12.5 },
    }, null);
    expect(r?.source).toBe('viewer-two-point-calibration');
    expect(r?.metresPerPixelX).toBeCloseTo(0.0125, 12);
    expect(r?.metresPerPixelY).toBeCloseTo(0.0125, 12);
  });

  it.each([
    ['m', 0.025, 25],
    ['cm', 2.5, 25],
    ['mm', 25, 25],
  ] as const)('ADR-929 §6.1 #1: σκηνή σε %s — η κλίμακα διαβάζεται στις μονάδες της βαθμονόμησης', (units, scale, mm) => {
    const r = resolveRasterPixelScale({
      ...base,
      calibration: { ...CALIBRATION, sceneUnits: units },
      transform: { ...base.transform, scaleX: scale, scaleY: scale },
    }, null);
    expect(r?.metresPerPixelX).toBeCloseTo(mm / 1000, 12);
  });

  it('η περιστροφή και η αναστροφή Y δεν αλλάζουν το μέγεθος του pixel', () => {
    const r = resolveRasterPixelScale({
      ...base,
      calibration: CALIBRATION,
      transform: { translateX: 900, translateY: -40, scaleX: 10, scaleY: 10, rotation: 37 },
    }, null);
    expect(r?.metresPerPixelX).toBeCloseTo(0.01, 12);
    expect(r?.metresPerPixelY).toBeCloseTo(0.01, 12);
  });

  it('μετρική τοποθέτηση ⇒ η βαθμονόμηση του viewer απαντά (είναι προβολή της κλίμακας του αρχείου, Δ4)', () => {
    const r = resolveRasterPixelScale({
      ...base,
      calibration: CALIBRATION,
      transform: { ...base.transform, scaleX: 20, scaleY: 20 },
    }, IMAGE_SCALE);
    expect(r?.source).toBe('viewer-two-point-calibration');
  });

  it('ελεύθερη τοποθέτηση + κλίμακα αρχείου σε εικόνα: μέτρα ανά πλάτος ÷ pixel πλάτους', () => {
    const r = resolveRasterPixelScale(base, IMAGE_SCALE);
    expect(r?.source).toBe('file-scale');
    expect(r?.metresPerPixelX).toBeCloseTo(0.025, 12);
    expect(r?.metresPerPixelY).toBeCloseTo(0.025, 12);
  });

  it('✅ [Α] έκλεισε: η κλίμακα αρχείου ισχύει και για PDF (χώρος pixel = ολόκληρη η σελίδα, χωρίς DPI)', () => {
    const pdf = { ...base, providerId: 'pdf-page' as const, naturalBounds: { width: 2384, height: 1684 } };
    const r = resolveRasterPixelScale(pdf, { space: 'pdf-page', metresPerSourceWidth: 59.4, sourceAspect: 2384 / 1684 });
    expect(r?.source).toBe('file-scale');
    expect(r?.metresPerPixelX).toBeCloseTo(59.4 / 2384, 12);
  });

  it('ανισοτροπία σαρωτή (`yRatio`) περνά στον άξονα Y', () => {
    const r = resolveRasterPixelScale(base, { ...IMAGE_SCALE, yRatio: 1.02 });
    expect(r?.metresPerPixelY).toBeCloseTo(0.025 * 1.02, 12);
  });

  it('άλλη αναλογία ⇒ άλλο σχέδιο ⇒ null, ποτέ σιωπηλή εφαρμογή', () => {
    expect(resolveRasterPixelScale(base, { ...IMAGE_SCALE, sourceAspect: 1.5 })).toBeNull();
  });

  it('άλλος χώρος (κλίμακα σελίδας PDF σε υπόβαθρο εικόνας) ⇒ null', () => {
    expect(resolveRasterPixelScale(base, { ...IMAGE_SCALE, space: 'pdf-page' })).toBeNull();
  });

  it('καμία πηγή ⇒ null, ποτέ υπόθεση «1 px = 1 mm»', () => {
    expect(resolveRasterPixelScale(base, null)).toBeNull();
  });

  it('εκφυλισμένη βαθμονόμηση (scale 0) ⇒ πέφτει στην κλίμακα του αρχείου, όχι 0 μέτρα', () => {
    const r = resolveRasterPixelScale({
      ...base,
      calibration: CALIBRATION,
      transform: { ...base.transform, scaleX: 0, scaleY: 0 },
    }, IMAGE_SCALE);
    expect(r?.source).toBe('file-scale');
  });
});
