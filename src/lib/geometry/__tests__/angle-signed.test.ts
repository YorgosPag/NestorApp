/**
 * `normalizeAngleDegSigned` — the (−180, 180] range an editor shows (Figma `rotation`, ADR-957 §3.30).
 */

import { normalizeAngleDegSigned } from '../angle';

describe('normalizeAngleDegSigned', () => {
  it.each([
    [0, 0],
    [45, 45],
    [180, 180],
    [-180, 180],
    [181, -179],
    [270, -90],
    [-190, 170],
    [540, 180],
    [-720, 0],
    [359.5, -0.5],
  ])('%p° → %p°', (input, expected) => {
    expect(normalizeAngleDegSigned(input)).toBeCloseTo(expected, 12);
  });

  it('never returns −0 or −180', () => {
    expect(Object.is(normalizeAngleDegSigned(-0), 0)).toBe(true);
    expect(Object.is(normalizeAngleDegSigned(-360), 0)).toBe(true);
    expect(normalizeAngleDegSigned(-180)).toBe(180);
  });

  it('a non-finite input is handed back for the caller to judge', () => {
    expect(normalizeAngleDegSigned(Number.NaN)).toBeNaN();
  });
});
