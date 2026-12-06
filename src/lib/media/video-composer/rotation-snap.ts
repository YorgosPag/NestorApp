/**
 * ADR-957 §3.30 Π6 — the POLICY of turning a layer by hand (decision Ε5): which angles a turn snaps to, and when.
 * The arithmetic (nearest multiple within a tolerance, signed range) is `snapAngleDeg` of `lib/geometry/angle`.
 *
 * 🔑 Ε5 (video / mobile editors + Figma, combined): a magnet at 0 / 90 / 180 / 270 without a key, its pull measured
 *   in SCREEN distance along the arc (not degrees — a big layer must not stick) · Shift = steps of 15° (Figma ·
 *   Sketch) · Ctrl/⌘ held = free. 45° without a key (the first handoff) was rejected in favour of Ε5.
 * 🔑 The pointer angle is RELATIVE to the press: the turn is «start rotation + how far the pointer went round the
 *   centre since the press», so pressing the handle never makes the layer jump.
 * 🔑 Angles are measured in the square space (x · aspect) like every turn of `rotated-box`; positive = clockwise
 *   on screen (y down).
 *
 * @module lib/media/video-composer/rotation-snap
 */

import { normalizeAngleDegSigned, radToDeg, snapAngleDeg } from '@/lib/geometry/angle';
import type { FrameVector } from './rotated-box';

export const ROTATION_SNAP = {
  /** Magnet without a key: the right angles. */
  magnetStepDeg: 90,
  /** Shift: fixed steps. */
  shiftStepDeg: 15,
  /** Keyboard `[` / `]`: one degree, Shift ×15 (Figma). */
  keyStepDeg: 1,
  /**
   * Upper bound of the magnet's pull, in degrees: the screen distance divided by the radius blows up near the
   * centre, where a hair of motion is a large angle — the pull never reaches past half way to the next 45°.
   */
  maxMagnetDeg: 22.5,
} as const;

export type RotationSnapMode = 'magnet' | 'step' | 'free';

/** Shift ⇒ steps · Ctrl/⌘ ⇒ free (wins over Shift: «no snapping» is the stronger ask) · neither ⇒ magnet. */
export function rotationSnapMode(keys: { readonly shift: boolean; readonly suspend: boolean }): RotationSnapMode {
  if (keys.suspend) return 'free';
  return keys.shift ? 'step' : 'magnet';
}

/**
 * The turn of a layer, snapped by the policy. `pullAlongArc` and `radius` are in the SAME length unit (the square
 * space): the magnet holds while the pointer is within `pullAlongArc` of the right angle, measured along its circle.
 */
export function snapLayerRotationDeg(
  rawDeg: number,
  mode: RotationSnapMode,
  pull: { readonly pullAlongArc: number; readonly radius: number },
): number {
  if (mode === 'free') return normalizeAngleDegSigned(rawDeg);
  if (mode === 'step') return snapAngleDeg(rawDeg, ROTATION_SNAP.shiftStepDeg, Infinity).deg;
  const tolerance = pull.radius > 0 ? Math.min(ROTATION_SNAP.maxMagnetDeg, radToDeg(pull.pullAlongArc / pull.radius)) : 0;
  return snapAngleDeg(rawDeg, ROTATION_SNAP.magnetStepDeg, tolerance).deg;
}

/** `point` relative to `centre` in the square space of a frame of `aspect` = width / height (units of frame height). */
export function squareOffset(point: FrameVector, centre: FrameVector, aspect: number): FrameVector {
  return { x: (point.x - centre.x) * aspect, y: point.y - centre.y };
}

/**
 * How far the pointer went round `centre` from `from` to `to`, in degrees, clockwise positive, in (−180, 180]. The
 * difference of two `atan2` — so the press itself is 0 and the layer never jumps when the handle is grabbed.
 */
export function pointerTurnDeg(centre: FrameVector, from: FrameVector, to: FrameVector, aspect: number): number {
  const a = squareOffset(from, centre, aspect);
  const b = squareOffset(to, centre, aspect);
  return normalizeAngleDegSigned(radToDeg(Math.atan2(b.y, b.x) - Math.atan2(a.y, a.x)));
}
