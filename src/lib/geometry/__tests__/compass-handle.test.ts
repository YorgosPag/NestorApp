/**
 * `compass-handle` — η ΜΙΑ λέξη των 8 λαβών πυξίδας: πρόσημα, μοίρες, γωνία/πλευρά (ADR-957 §3.30).
 */

import {
  COMPASS_HANDLE_DEG,
  compassHandleSign,
  isCompassCorner,
  type CompassCornerSign,
  type CompassHandle,
} from '../compass-handle';

const HANDLES = Object.keys(COMPASS_HANDLE_DEG) as CompassHandle[];

/** Πρόσημο συνιστώσας με στρογγύλευση του θορύβου του `cos(90°)` και χωρίς −0 (το `toBe` τα ξεχωρίζει). */
function signOf(component: number): number {
  return Math.sign(Math.round(component * 1e9)) + 0;
}

describe('compassHandleSign', () => {
  it.each<[CompassHandle, -1 | 0 | 1, -1 | 0 | 1]>([
    ['n', 0, -1],
    ['ne', 1, -1],
    ['e', 1, 0],
    ['se', 1, 1],
    ['s', 0, 1],
    ['sw', -1, 1],
    ['w', -1, 0],
    ['nw', -1, -1],
  ])('%s → x %p · y %p (x δεξιά, y κάτω)', (handle, x, y) => {
    expect(compassHandleSign(handle)).toEqual({ x, y });
  });

  it('γωνία ⇒ και τα δύο πρόσημα μη μηδενικά (overload)', () => {
    const corner: CompassCornerSign = compassHandleSign('sw');
    expect(corner).toEqual({ x: -1, y: 1 });
  });

  it('συμφωνεί με το COMPASS_HANDLE_DEG: x = sin, y = −cos (0 = πάνω, δεξιόστροφα, y κάτω)', () => {
    for (const handle of HANDLES) {
      const rad = (COMPASS_HANDLE_DEG[handle] * Math.PI) / 180;
      const { x, y } = compassHandleSign(handle);
      expect(x).toBe(signOf(Math.sin(rad)));
      expect(y).toBe(signOf(-Math.cos(rad)));
    }
  });
});

describe('COMPASS_HANDLE_DEG', () => {
  it('8 λαβές, ανά 45°, δεξιόστροφα από το «πάνω»', () => {
    expect(COMPASS_HANDLE_DEG).toEqual({ n: 0, ne: 45, e: 90, se: 135, s: 180, sw: 225, w: 270, nw: 315 });
  });
});

describe('isCompassCorner', () => {
  it.each<[CompassHandle, boolean]>([
    ['n', false], ['ne', true], ['e', false], ['se', true],
    ['s', false], ['sw', true], ['w', false], ['nw', true],
  ])('%s → %p', (handle, expected) => {
    expect(isCompassCorner(handle)).toBe(expected);
  });

  it('γωνία ⇔ και οι δύο άξονες πιάνονται', () => {
    for (const handle of HANDLES) {
      const { x, y } = compassHandleSign(handle);
      expect(isCompassCorner(handle)).toBe(x !== 0 && y !== 0);
    }
  });
});
