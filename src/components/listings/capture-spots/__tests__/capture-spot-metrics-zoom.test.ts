/**
 * ADR-897 §3.11 — λαβές σταθερού μεγέθους ΟΘΟΝΗΣ στο ζουμ του επεξεργαστή (Figma). Ζουμ 1 (δημόσιος θεατής) ⇒
 * ακριβώς τα ίδια μεγέθη με πριν· ζουμ Ν ⇒ 1/Ν σε μονάδες εικόνας, άρα ίδια στην οθόνη.
 */

import { captureSpotMetrics } from '../capture-spot-metrics';

const IMAGE = { width: 2000, height: 1000 };

describe('captureSpotMetrics — ζουμ', () => {
  it('Μ1 — χωρίς ζουμ: αμετάβλητα (ο δημόσιος θεατής δεν αλλάζει)', () => {
    expect(captureSpotMetrics(IMAGE)).toEqual(captureSpotMetrics(IMAGE, 1));
    expect(captureSpotMetrics(IMAGE).handle).toBeCloseTo(2000 * 0.012);
  });

  it('Μ2 — ζουμ 4 ⇒ κάθε μέγεθος στο 1/4 σε μονάδες εικόνας', () => {
    const base = captureSpotMetrics(IMAGE);
    const zoomed = captureSpotMetrics(IMAGE, 4);
    for (const key of Object.keys(base) as (keyof typeof base)[]) expect(zoomed[key]).toBeCloseTo(base[key] / 4);
  });

  it('Μ3 — άκυρο ζουμ δεν δίνει άπειρο ή NaN', () => {
    expect(captureSpotMetrics(IMAGE, 0)).toEqual(captureSpotMetrics(IMAGE));
    expect(captureSpotMetrics(IMAGE, -2)).toEqual(captureSpotMetrics(IMAGE));
  });
});
