/**
 * `ANGULAR_TOLERANCE_RAD` + `anglesEqualDeg` — ισότητα γωνιών με ΔΗΛΩΜΕΝΗ ανοχή (ADR-962 Δ6).
 *
 * Μέγεθος: OCCT `Precision::Angular() { return 1.e-12; }` (V7_8_0, `src/Precision/Precision.hxx`).
 */

import { ANGULAR_TOLERANCE_RAD, anglesEqualDeg, radToDeg } from '../angle';

/** Ο αμέσως επόμενος double (1 ulp προς τα πάνω), για θετικό πεπερασμένο `x`. */
function nextUp(x: number): number {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, x);
  view.setBigUint64(0, view.getBigUint64(0) + BigInt(1));
  return view.getFloat64(0);
}

describe('ANGULAR_TOLERANCE_RAD', () => {
  it('is the OCCT Precision::Angular() magnitude', () => {
    expect(ANGULAR_TOLERANCE_RAD).toBe(1e-12);
  });
});

describe('anglesEqualDeg', () => {
  it('the two producers of the stair pitch differ in the last bit — and are equal', () => {
    const a = Math.atan2(170, 290);
    const legacy = (a * 180) / Math.PI;
    const canonical = radToDeg(a);
    expect(legacy).not.toBe(canonical); // η προϋπόθεση: χωρίς αυτήν το test δεν φυλάει τίποτα
    expect(anglesEqualDeg(legacy, canonical)).toBe(true);
  });

  it('1 ulp apart → equal', () => {
    expect(anglesEqualDeg(32.005383208083494, nextUp(32.005383208083494))).toBe(true);
  });

  it('across the 0/360 seam → equal (short way round)', () => {
    expect(anglesEqualDeg(360, 0)).toBe(true);
    expect(anglesEqualDeg(359.9999999999999, 0)).toBe(true);
  });

  it('a real difference is NOT swallowed', () => {
    expect(anglesEqualDeg(30, 30.000001)).toBe(false);
    expect(anglesEqualDeg(0, 180)).toBe(false);
  });

  it('the boundary sits at the tolerance, not around it', () => {
    const justInside = radToDeg(ANGULAR_TOLERANCE_RAD * 0.5);
    const justOutside = radToDeg(ANGULAR_TOLERANCE_RAD * 2);
    expect(anglesEqualDeg(10, 10 + justInside)).toBe(true);
    expect(anglesEqualDeg(10, 10 + justOutside)).toBe(false);
  });

  it('a non-finite input is never equal', () => {
    expect(anglesEqualDeg(Number.NaN, Number.NaN)).toBe(false);
    expect(anglesEqualDeg(Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY)).toBe(false);
  });
});
