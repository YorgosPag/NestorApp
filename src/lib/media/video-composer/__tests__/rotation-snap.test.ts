/**
 * ADR-957 §3.30 Π6 — the policy of turning a layer by hand (Ε5): magnet at the right angles with a pull measured along
 * the arc (bounded at 22,5°) · Shift = 15° steps · Ctrl/⌘ = free, winning over Shift · the pointer angle relative to the press.
 */

import {
  ROTATION_SNAP,
  pointerTurnDeg,
  rotationSnapMode,
  snapLayerRotationDeg,
  squareOffset,
} from '../rotation-snap';

/** A pointer far from the centre: the pull of 0.01 along the arc is ~1.15° there. */
const FAR = { pullAlongArc: 0.01, radius: 0.5 };
/** A pointer almost on the centre: the pull in degrees would explode — the bound holds it. */
const NEAR = { pullAlongArc: 0.01, radius: 0.001 };

describe('rotationSnapMode', () => {
  it('no key ⇒ magnet · Shift ⇒ step · Ctrl/⌘ ⇒ free', () => {
    expect(rotationSnapMode({ shift: false, suspend: false })).toBe('magnet');
    expect(rotationSnapMode({ shift: true, suspend: false })).toBe('step');
    expect(rotationSnapMode({ shift: false, suspend: true })).toBe('free');
  });

  it('Ctrl/⌘ wins over Shift: «no snapping» is the stronger ask', () => {
    expect(rotationSnapMode({ shift: true, suspend: true })).toBe('free');
  });
});

describe('snapLayerRotationDeg — magnet (no key)', () => {
  it('within the pull along the arc ⇒ the right angle', () => {
    expect(snapLayerRotationDeg(89.5, 'magnet', FAR)).toBe(90);
    expect(snapLayerRotationDeg(-0.8, 'magnet', FAR)).toBe(0);
    expect(snapLayerRotationDeg(179.5, 'magnet', FAR)).toBe(180);
    expect(snapLayerRotationDeg(-90.6, 'magnet', FAR)).toBe(-90);
  });

  it('outside the pull ⇒ the angle itself (a big layer does not stick)', () => {
    expect(snapLayerRotationDeg(88, 'magnet', FAR)).toBe(88);
    expect(snapLayerRotationDeg(45, 'magnet', FAR)).toBe(45);
  });

  it('a tiny radius is bounded at 22,5° — never past half way to the next 45°', () => {
    expect(ROTATION_SNAP.maxMagnetDeg).toBe(22.5);
    expect(snapLayerRotationDeg(68, 'magnet', NEAR)).toBe(90);
    expect(snapLayerRotationDeg(67, 'magnet', NEAR)).toBe(67);
  });

  it('a zero radius (pointer on the centre) ⇒ no pull at all', () => {
    expect(snapLayerRotationDeg(89.9, 'magnet', { pullAlongArc: 0.01, radius: 0 })).toBe(89.9);
  });
});

describe('snapLayerRotationDeg — Shift and Ctrl/⌘', () => {
  it('Shift ⇒ always the nearest multiple of 15°, whatever the pull', () => {
    expect(ROTATION_SNAP.shiftStepDeg).toBe(15);
    expect(snapLayerRotationDeg(22, 'step', FAR)).toBe(15);
    expect(snapLayerRotationDeg(23, 'step', NEAR)).toBe(30);
    expect(snapLayerRotationDeg(-172, 'step', FAR)).toBe(-165);
  });

  it('Ctrl/⌘ ⇒ the raw angle, only wrapped to (−180, 180]', () => {
    expect(snapLayerRotationDeg(89.9, 'free', FAR)).toBe(89.9);
    expect(snapLayerRotationDeg(370, 'free', FAR)).toBe(10);
  });
});

describe('pointerTurnDeg — relative to the press', () => {
  const centre = { x: 0.5, y: 0.5 };

  it('the press itself (from = to) is 0: grabbing the handle never makes the layer jump', () => {
    expect(pointerTurnDeg(centre, { x: 0.5, y: 0.2 }, { x: 0.5, y: 0.2 }, 1)).toBe(0);
    expect(pointerTurnDeg(centre, { x: 0.71, y: 0.13 }, { x: 0.71, y: 0.13 }, 16 / 9)).toBe(0);
  });

  it('up → right is a quarter turn clockwise (+90), right → up is −90', () => {
    expect(pointerTurnDeg(centre, { x: 0.5, y: 0.2 }, { x: 0.8, y: 0.5 }, 1)).toBeCloseTo(90, 10);
    expect(pointerTurnDeg(centre, { x: 0.8, y: 0.5 }, { x: 0.5, y: 0.2 }, 1)).toBeCloseTo(-90, 10);
  });

  it('measured in the square space: on 16:9 a quarter turn is 0.3 / aspect along x', () => {
    const aspect = 16 / 9;
    expect(pointerTurnDeg(centre, { x: 0.5, y: 0.2 }, { x: 0.5 + 0.3 / aspect, y: 0.5 }, aspect)).toBeCloseTo(90, 10);
    expect(squareOffset({ x: 0.5 + 0.3 / aspect, y: 0.5 }, centre, aspect).x).toBeCloseTo(0.3, 12);
  });

  it('crossing the back (±180) stays a small turn, not a full one', () => {
    expect(pointerTurnDeg(centre, { x: 0.2, y: 0.49 }, { x: 0.2, y: 0.51 }, 1)).toBeLessThan(0);
    expect(Math.abs(pointerTurnDeg(centre, { x: 0.2, y: 0.49 }, { x: 0.2, y: 0.51 }, 1))).toBeLessThan(5);
  });
});
