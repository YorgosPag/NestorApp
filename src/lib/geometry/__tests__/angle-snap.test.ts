/**
 * `snapAngleDeg` — the generic angle snap (step + tolerance, signed range) of ADR-957 §3.30 Π6.
 */
import { snapAngleDeg } from '../angle';

describe('snapAngleDeg', () => {
  it('magnet: within tolerance ⇒ the nearest multiple, flagged', () => {
    expect(snapAngleDeg(88, 90, 3)).toEqual({ deg: 90, snapped: true });
    expect(snapAngleDeg(-2.5, 90, 3)).toEqual({ deg: 0, snapped: true });
  });

  it('magnet: outside tolerance ⇒ the angle itself, normalized, not flagged', () => {
    expect(snapAngleDeg(80, 90, 3)).toEqual({ deg: 80, snapped: false });
    expect(snapAngleDeg(270.5, 90, 0.1)).toEqual({ deg: -89.5, snapped: false });
  });

  it('step: infinite tolerance ⇒ always the nearest multiple', () => {
    expect(snapAngleDeg(22, 15, Infinity)).toEqual({ deg: 15, snapped: true });
    expect(snapAngleDeg(-172, 15, Infinity)).toEqual({ deg: -165, snapped: true });
  });

  it('the result lives in (−180, 180]: 180 and −180 are the same, shown as 180', () => {
    expect(snapAngleDeg(-179, 90, 3).deg).toBe(180);
    expect(snapAngleDeg(271, 90, 3).deg).toBe(-90);
  });

  it('a non-positive or non-finite step only normalizes', () => {
    expect(snapAngleDeg(370, 0, Infinity)).toEqual({ deg: 10, snapped: false });
    expect(snapAngleDeg(370, Number.NaN, Infinity)).toEqual({ deg: 10, snapped: false });
  });
});
