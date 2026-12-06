/**
 * ADR-957 §3.30 (Φ3) — a layer box turned about its centre: the ONE home of "rotation in the square space".
 *
 * 🔑 The timeline keeps boxes in frame FRACTIONS; fractions of a non-square frame are not the same length on both axes,
 *   so a turn computed on them would shear a square into a rhombus. Every rotation here happens in a square space —
 *   x scaled by `aspect` (frame width / height) — and comes back. Same convention as the output pixels.
 * 🔑 Radians inside, positive = clockwise on screen (y down — `ctx.rotate`, CSS `rotate()`, Lottie `r`); the stored
 *   degrees (ADR-957 §3.30 Ε1) are converted once, at the edge, with `degToRad` of `lib/geometry/angle`.
 * 🔑 Thin on purpose: the matrix is `rotationAffine` of `lib/geometry/affine-2x3` — no rotation is written by hand here.
 *
 * @module lib/media/video-composer/rotated-box
 */

import { type Affine2x3, applyAffine, rotationAffine } from '@/lib/geometry/affine-2x3';

/** A point or a motion in frame fractions. */
export interface FrameVector {
  readonly x: number;
  readonly y: number;
}

/** `vector` (frame fractions) turned by `radians` in the square space of a frame of `aspect` = width / height. */
function turnInSquareSpace(vector: FrameVector, radians: number, aspect: number): FrameVector {
  const turned = applyAffine(rotationAffine(radians), { x: vector.x * aspect, y: vector.y });
  return { x: turned.x / aspect, y: turned.y };
}

/**
 * A frame-fraction motion expressed along the box's own axes (the box turned by `rotation`). `rotation = 0` returns
 * the very same motion.
 */
export function toLocalDelta(delta: FrameVector, rotation: number, aspect: number): FrameVector {
  return rotation === 0 ? delta : turnInSquareSpace(delta, -rotation, aspect);
}

/** The inverse of {@link toLocalDelta}: a motion along the box's own axes, back in frame fractions. */
export function toFrameDelta(local: FrameVector, rotation: number, aspect: number): FrameVector {
  return rotation === 0 ? local : turnInSquareSpace(local, rotation, aspect);
}

/** A box: frame fractions or pixels — the same shape as `TimelineBox` / `PixelBox`. */
interface AxisBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/**
 * Turn by `radians` about `pivot`, in a SQUARE space (pixels). The matrix is `rotationAffine`; only the translation
 * that keeps `pivot` in place is added here — no rotation written by hand.
 */
export function turnAboutAffine(radians: number, pivot: FrameVector): Affine2x3 {
  const turn = rotationAffine(radians);
  const moved = applyAffine(turn, pivot);
  return { ...turn, e: pivot.x - moved.x, f: pivot.y - moved.y };
}

/** The 4 corners of `box` in screen order nw · ne · se · sw — unturned. */
function boxCorners(box: AxisBox): FrameVector[] {
  const right = box.x + box.w;
  const bottom = box.y + box.h;
  return [{ x: box.x, y: box.y }, { x: right, y: box.y }, { x: right, y: bottom }, { x: box.x, y: bottom }];
}

/**
 * The corners (nw · ne · se · sw) of `box` (frame fractions) turned by `radians` about its centre, back in frame
 * fractions. The turn happens in the square space (x · `aspect`), so a square stays a square on screen.
 * `radians = 0` ⇒ the plain corners, bit for bit.
 */
export function turnedBoxCorners(box: AxisBox, radians: number, aspect: number): FrameVector[] {
  const corners = boxCorners(box);
  if (radians === 0) return corners;
  const pivot = { x: (box.x + box.w / 2) * aspect, y: box.y + box.h / 2 };
  const turn = turnAboutAffine(radians, pivot);
  return corners.map((corner) => {
    const turned = applyAffine(turn, { x: corner.x * aspect, y: corner.y });
    return { x: turned.x / aspect, y: turned.y };
  });
}

/** The axis-aligned box around `points` (the outline a turned shape needs on an unturned screen). */
export function pointsBounds(points: readonly FrameVector[]): AxisBox {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
