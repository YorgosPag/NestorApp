/**
 * ADR-957 §3.30 (Φ3) — rotation in the square space: the direction of the turn, the aspect correction, the round trip.
 */

import { applyAffine, rotationAffine } from '@/lib/geometry/affine-2x3';
import { pointsBounds, toFrameDelta, toLocalDelta, turnAboutAffine, turnedBoxCorners } from '../rotated-box';

describe('rotationAffine (lib/geometry) — the direction of ctx.rotate', () => {
  it('a positive quarter turn takes +x to +y: clockwise on a y-down screen', () => {
    const p = applyAffine(rotationAffine(Math.PI / 2), { x: 1, y: 0 });
    expect(p.x).toBeCloseTo(0, 12);
    expect(p.y).toBeCloseTo(1, 12);
  });

  it('is the matrix the canvas applies: ctx.rotate(θ) = transform(cos, sin, −sin, cos, 0, 0)', () => {
    const θ = 0.7;
    expect(rotationAffine(θ)).toEqual({ a: Math.cos(θ), b: Math.sin(θ), c: -Math.sin(θ), d: Math.cos(θ), e: 0, f: 0 });
  });
});

describe('toFrameDelta — the inverse of toLocalDelta', () => {
  const ANGLES = [Math.PI / 6, Math.PI / 2, (-3 * Math.PI) / 4];
  const ASPECTS = [1, 16 / 9, 9 / 16];

  it.each(ANGLES.flatMap((θ) => ASPECTS.map((aspect) => [θ, aspect])))('θ = %p, aspect = %p: round trip', (θ, aspect) => {
    const d = { x: 0.13, y: -0.07 };
    const back = toFrameDelta(toLocalDelta(d, θ, aspect), θ, aspect);
    expect(back.x).toBeCloseTo(d.x, 12);
    expect(back.y).toBeCloseTo(d.y, 12);
  });

  it('turns in the SQUARE space: a quarter turn of a 16:9 frame maps width-fractions to height-fractions by the aspect', () => {
    // One unit along the box's x on a 16:9 frame is 16/9 units of height; turned 90° clockwise it points down.
    const down = toFrameDelta({ x: 0.1, y: 0 }, Math.PI / 2, 16 / 9);
    expect(down.x).toBeCloseTo(0, 12);
    expect(down.y).toBeCloseTo(0.1 * (16 / 9), 12);
  });

  it('rotation 0 hands back the very same motion', () => {
    const d = { x: 0.1, y: 0.2 };
    expect(toFrameDelta(d, 0, 0.5625)).toBe(d);
  });
});

describe('turnAboutAffine · turnedBoxCorners · pointsBounds (Κ2–Κ4)', () => {
  it('turnAboutAffine keeps the pivot in place and turns everything else about it', () => {
    const pivot = { x: 30, y: 40 };
    const m = turnAboutAffine(Math.PI / 2, pivot);
    const still = applyAffine(m, pivot);
    expect(still.x).toBeCloseTo(30, 12);
    expect(still.y).toBeCloseTo(40, 12);
    const p = applyAffine(m, { x: 40, y: 40 });
    expect(p.x).toBeCloseTo(30, 12);
    expect(p.y).toBeCloseTo(50, 12);
  });

  it('rotation 0 ⇒ the plain corners nw · ne · se · sw, bit for bit', () => {
    expect(turnedBoxCorners({ x: 0.1, y: 0.2, w: 0.3, h: 0.4 }, 0, 16 / 9)).toEqual([
      { x: 0.1, y: 0.2 }, { x: 0.1 + 0.3, y: 0.2 }, { x: 0.1 + 0.3, y: 0.2 + 0.4 }, { x: 0.1, y: 0.2 + 0.4 },
    ]);
  });

  it('a quarter turn of a square box on a 16:9 frame stays a square ON SCREEN (fractions scaled by the aspect)', () => {
    const aspect = 16 / 9;
    // A square on screen: w (fraction of width) · aspect = h (fraction of height).
    const box = { x: 0.4, y: 0.3, w: 0.18, h: 0.18 * aspect };
    const corners = turnedBoxCorners(box, Math.PI / 2, aspect);
    const bounds = pointsBounds(corners);
    expect(bounds.w).toBeCloseTo(box.w, 12);
    expect(bounds.h).toBeCloseTo(box.h, 12);
    // nw goes where ne was (clockwise on a y-down screen).
    expect(corners[0].x).toBeCloseTo(box.x + box.w, 12);
    expect(corners[0].y).toBeCloseTo(box.y, 12);
  });

  it('a 45° turn of a 16:9 frame grows the bounding box by the on-screen diagonal, not the fraction one', () => {
    const aspect = 16 / 9;
    const box = { x: 0.4, y: 0.4, w: 0.1, h: 0.1 };
    const bounds = pointsBounds(turnedBoxCorners(box, Math.PI / 4, aspect));
    const wPx = 0.1 * aspect;
    const hPx = 0.1;
    const side = (wPx + hPx) * Math.SQRT1_2;
    expect(bounds.w).toBeCloseTo(side / aspect, 12);
    expect(bounds.h).toBeCloseTo(side, 12);
  });
});
