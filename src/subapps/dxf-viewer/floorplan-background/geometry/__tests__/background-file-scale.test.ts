/**
 * ADR-340 §3.13 Β — η κλίμακα του ΑΡΧΕΙΟΥ προβαλλόμενη στο υπόβαθρο: ένας αριθμός, μία τοποθέτηση.
 *
 * Τα κρίσιμα: (1) βαθμονόμηση viewer → δήλωση αρχείου → παραγόμενη θέση = η ΙΔΙΑ θέση (καμία μετακίνηση στη μετάβαση)·
 * (2) αλλαγή κλίμακας ⇒ το σημείο αγκύρωσης μένει στον ίδιο κόσμο· (3) άλλη αναλογία / άλλος χώρος ⇒ `null`, ποτέ σιωπηλά.
 */

import { applyAffine } from '@/lib/geometry/affine-2x3';
import type { PageMeasurementScale } from '@/lib/files/measurement-scale';
import {
  derivedMetricTransform,
  pageScaleInputOfViewerCalibration,
} from '../background-file-scale';

/** Το υποκείμενο της προβολής — εσωτερικός τύπος του module, διαβασμένος από την υπογραφή του (ADR-796). */
type BackgroundScaleSubject = Parameters<typeof pageScaleInputOfViewerCalibration>[0];
import { pixelScaleOfFileScale } from '../raster-pixel-scale';
import { rasterToSceneAffine } from '../raster-scene-mapping';
import type { CalibrationData } from '../../providers/types';

const CALIBRATION: CalibrationData = {
  method: 'two-point',
  pointA: { x: 100, y: 100 },
  pointB: { x: 500, y: 100 },
  realDistance: 4,
  unit: 'm',
  rotationDerived: false,
  calibratedAt: 1,
  calibratedBy: 'u1',
  sceneUnits: 'm',
};

function subject(extra: Partial<BackgroundScaleSubject> = {}): BackgroundScaleSubject {
  return {
    providerId: 'image',
    naturalBounds: { width: 1000, height: 800 },
    transform: { translateX: 5, translateY: -3, scaleX: 0.01, scaleY: 0.01, rotation: 30 },
    calibration: CALIBRATION,
    ...extra,
  };
}

function asPage(bg: BackgroundScaleSubject): PageMeasurementScale {
  const input = pageScaleInputOfViewerCalibration(bg);
  if (input === null) throw new Error('expected a page scale');
  return { ...input, method: 'two-point', calibratedBy: 'u1', calibratedAt: '2026-11-30T00:00:00.000Z' };
}

const close = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1e-9 * Math.max(1, Math.abs(b)));

describe('pageScaleInputOfViewerCalibration', () => {
  it('μετατρέπει 0,01 m/px σε 10 m ανά πλάτος πηγής 1000 px, με απόδειξη σε κλάσματα', () => {
    const page = pageScaleInputOfViewerCalibration(subject());
    expect(page).toMatchObject({ space: 'image', sourceAspect: 1.25, evidence: { kind: 'two-point', distance: 4, unit: 'm' } });
    close(page!.metresPerSourceWidth, 10);
    expect(page!.evidence).toMatchObject({ a: { x: 0.1, y: 0.125 }, b: { x: 0.5, y: 0.125 } });
    expect(page!.yRatio).toBeUndefined();
  });

  it('PDF ⇒ χώρος `pdf-page`· σκηνή σε mm ⇒ ίδια μέτρα', () => {
    const page = pageScaleInputOfViewerCalibration(subject({
      providerId: 'pdf-page',
      transform: { translateX: 0, translateY: 0, scaleX: 10, scaleY: 10, rotation: 0 },
      calibration: { ...CALIBRATION, sceneUnits: 'mm' },
    }));
    expect(page?.space).toBe('pdf-page');
    close(page!.metresPerSourceWidth, 10);
  });

  it('χωριστή κλίμακα Y ⇒ `yRatio`', () => {
    const page = pageScaleInputOfViewerCalibration(subject({ transform: { translateX: 0, translateY: 0, scaleX: 0.01, scaleY: 0.0102, rotation: 0 } }));
    close(page!.yRatio!, 1.02);
  });

  it('πόδια ⇒ η απόσταση γράφεται σε μέτρα', () => {
    const page = pageScaleInputOfViewerCalibration(subject({ calibration: { ...CALIBRATION, realDistance: 10, unit: 'ft' } }));
    expect(page!.evidence).toMatchObject({ unit: 'm' });
    close((page!.evidence as { distance: number }).distance, 3.048);
  });

  it('χωρίς βαθμονόμηση ή με σημείο εκτός εικόνας ⇒ `null`', () => {
    expect(pageScaleInputOfViewerCalibration(subject({ calibration: null }))).toBeNull();
    expect(pageScaleInputOfViewerCalibration(subject({ calibration: { ...CALIBRATION, pointB: { x: 1200, y: 0 } } }))).toBeNull();
  });
});

describe('derivedMetricTransform', () => {
  it('ΣΤΡΟΓΓΥΛΟ ΤΑΞΙΔΙ: βαθμονόμηση → αρχείο → θέση = η ίδια θέση (η μετάβαση δεν μετακινεί τίποτα)', () => {
    const bg = subject();
    const next = derivedMetricTransform(bg, asPage(bg))!;
    for (const key of ['translateX', 'translateY', 'scaleX', 'scaleY', 'rotation'] as const) close(next[key], bg.transform[key]);
  });

  it('διπλάσια κλίμακα ⇒ διπλάσιο scale, το σημείο αγκύρωσης μένει στον ίδιο κόσμο, ίδια περιστροφή', () => {
    const bg = subject();
    const page = asPage(bg);
    const next = derivedMetricTransform(bg, { ...page, metresPerSourceWidth: page.metresPerSourceWidth * 2 })!;
    close(next.scaleX, 0.02);
    close(next.scaleY, 0.02);
    expect(next.rotation).toBe(30);
    const before = applyAffine(rasterToSceneAffine(bg), CALIBRATION.pointA);
    const after = applyAffine(rasterToSceneAffine({ transform: next, naturalBounds: bg.naturalBounds }), CALIBRATION.pointA);
    close(after.x, before.x);
    close(after.y, before.y);
  });

  it('κρατά την αναστροφή (αρνητικό scale)', () => {
    const bg = subject({ transform: { translateX: 0, translateY: 0, scaleX: -0.01, scaleY: 0.01, rotation: 0 } });
    expect(derivedMetricTransform(bg, asPage(subject()))!.scaleX).toBeLessThan(0);
  });

  it('χωρίς βαθμονόμηση ⇒ `null` (ελεύθερη προσαρμογή, κανένας μετρικός ισχυρισμός)', () => {
    expect(derivedMetricTransform(subject({ calibration: null }), asPage(subject()))).toBeNull();
  });
});

describe('pixelScaleOfFileScale', () => {
  const page = asPage(subject());

  it('άλλη αναλογία ⇒ `null` (άλλο σχέδιο)', () => {
    expect(pixelScaleOfFileScale(page, { providerId: 'image', naturalBounds: { width: 1000, height: 1000 } })).toBeNull();
  });

  it('άλλος χώρος ⇒ `null`', () => {
    expect(pixelScaleOfFileScale(page, { providerId: 'pdf-page', naturalBounds: { width: 1000, height: 800 } })).toBeNull();
  });

  it('ίδιο σχέδιο σε άλλη ανάλυση ⇒ ίδια μέτρα ανά πλάτος, άλλα μέτρα/pixel', () => {
    const scale = pixelScaleOfFileScale(page, { providerId: 'image', naturalBounds: { width: 2000, height: 1600 } })!;
    close(scale.metresPerPixelX, 0.005);
  });
});
