/**
 * ADR-957 §3.21 — the ONE time ↔ position mapping of the editor's lanes (scene lane, audio lane, …) and the pure algebra
 * of editing a box on a lane: drag, keyboard nudge, snap.
 *
 * 🔑 Position comes ONLY from `laneSpan` — a box never computes its own left/width.
 * 🔑 Gaps are absolute: nothing here pushes, packs or clamps against a neighbour. The lane clamps to `[0, duration]` and to
 *   a minimum length of one frame; every other limit belongs to the consumer, who receives the proposed change.
 * 🔑 Edits land on the frame grid (`fps`) — the encoder renders whole frames, so a box edge between two frames does not exist.
 *
 * Zero React, zero DOM (except the `DOMRect`-shaped input of `ratioAtClientX`) ⇒ tested without a browser.
 *
 * @module components/video-composer/lanes/timeline-lane-geometry
 */

import type { TimelineSpanEdge, TimelineSpanEdit } from '@/lib/media/video-composer';

export interface TimelineLaneItem {
  readonly id: string;
  readonly startSec: number;
  readonly endSec: number;
  readonly label: string;
}

/** What an edit moves: the whole box, or one of its edges — THE neutral `TimelineSpanEdge`. */
export type LaneEdge = TimelineSpanEdge;

/** A proposed change of one box (the consumer decides whether to accept it) — THE neutral `TimelineSpanEdit`. */
export type LaneItemChange = TimelineSpanEdit;

/** Position on a lane as fractions (0 … 1) of its width. */
export interface LaneSpan {
  readonly start: number;
  readonly width: number;
}

/** The limits every lane edit respects. */
export interface LaneEditLimits {
  readonly durationSec: number;
  readonly fps: number;
}

/** Keyboard nudge: one frame, or one second with Shift (Premiere · Final Cut · DaVinci). */
export const LANE_COARSE_STEP_SEC = 1;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function unit(value: number): number {
  return Number.isFinite(value) ? clamp(value, 0, 1) : 0;
}

/** Where a pointer is along an element, as a fraction (0 … 1) of its width; a zero-width element ⇒ 0. */
export function ratioAtClientX(rect: Pick<DOMRect, 'left' | 'width'>, clientX: number): number {
  return rect.width > 0 ? unit((clientX - rect.left) / rect.width) : 0;
}

/** The box of an item on a lane of `durationSec` seconds. Unknown duration ⇒ an empty span at 0. */
export function laneSpan(item: Pick<TimelineLaneItem, 'startSec' | 'endSec'>, durationSec: number): LaneSpan {
  if (!(durationSec > 0)) return { start: 0, width: 0 };
  const start = unit(item.startSec / durationSec);
  const end = unit(item.endSec / durationSec);
  return { start, width: Math.max(0, end - start) };
}

/** The time at a fraction of the lane. */
export function secAtRatio(ratio: number, durationSec: number): number {
  return durationSec > 0 ? unit(ratio) * durationSec : 0;
}

/** Seconds covered by `px` css pixels of a lane `laneWidthPx` wide. */
export function secPerPx(px: number, laneWidthPx: number, durationSec: number): number {
  return laneWidthPx > 0 && durationSec > 0 ? (px / laneWidthPx) * durationSec : 0;
}

/** The nearest target within `toleranceSec`, or `sec` itself. On a tie the first listed target wins. */
export function snapSec(sec: number, targetsSec: readonly number[], toleranceSec: number): number {
  let best = sec;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const target of targetsSec) {
    const distance = Math.abs(target - sec);
    if (distance <= toleranceSec && distance < bestDistance) {
      best = target;
      bestDistance = distance;
    }
  }
  return best;
}

function onFrameGrid(sec: number, fps: number): number {
  return fps > 0 ? Math.round(sec * fps) / fps : sec;
}

/**
 * The item after moving `edge` by `deltaSec`, kept inside `[0, duration]`, at least one frame long, on the frame grid.
 * `move` keeps the length; `start`/`end` keep the other edge.
 */
export function applyLaneEdit(
  item: Pick<TimelineLaneItem, 'startSec' | 'endSec'>,
  edge: LaneEdge,
  deltaSec: number,
  limits: LaneEditLimits,
): LaneItemChange {
  const { durationSec, fps } = limits;
  const minLength = fps > 0 ? 1 / fps : 0;
  const delta = Number.isFinite(deltaSec) ? deltaSec : 0;
  if (edge === 'move') {
    const length = Math.min(item.endSec - item.startSec, durationSec);
    const startSec = onFrameGrid(clamp(item.startSec + delta, 0, durationSec - length), fps);
    return { startSec, endSec: startSec + length, edge };
  }
  if (edge === 'start') {
    const startSec = onFrameGrid(clamp(item.startSec + delta, 0, item.endSec - minLength), fps);
    return { startSec, endSec: item.endSec, edge };
  }
  const endSec = onFrameGrid(clamp(item.endSec + delta, item.startSec + minLength, durationSec), fps);
  return { startSec: item.startSec, endSec, edge };
}

/** A keyboard nudge: ±1 frame, or ±1 s when `coarse`. */
export function nudgeEdit(
  item: Pick<TimelineLaneItem, 'startSec' | 'endSec'>,
  edge: LaneEdge,
  direction: -1 | 1,
  coarse: boolean,
  limits: LaneEditLimits,
): LaneItemChange {
  const step = coarse || !(limits.fps > 0) ? LANE_COARSE_STEP_SEC : 1 / limits.fps;
  return applyLaneEdit(item, edge, direction * step, limits);
}

/** How far a drag of `deltaSec` must be corrected so that the moving edge (or the nearer of the two) lands on a target. */
function snapCorrection(
  item: Pick<TimelineLaneItem, 'startSec' | 'endSec'>,
  edge: LaneEdge,
  deltaSec: number,
  targetsSec: readonly number[],
  toleranceSec: number,
): number {
  const correctionOf = (sec: number) => snapSec(sec, targetsSec, toleranceSec) - sec;
  if (edge === 'start') return correctionOf(item.startSec + deltaSec);
  if (edge === 'end') return correctionOf(item.endSec + deltaSec);
  const atStart = correctionOf(item.startSec + deltaSec);
  const atEnd = correctionOf(item.endSec + deltaSec);
  if (atStart === 0) return atEnd;
  if (atEnd === 0) return atStart;
  return Math.abs(atStart) <= Math.abs(atEnd) ? atStart : atEnd;
}

/** A pointer drag of `deltaSec` from the item as it was when the drag began, snapped to `targetsSec`. */
export function dragEdit(
  item: Pick<TimelineLaneItem, 'startSec' | 'endSec'>,
  edge: LaneEdge,
  deltaSec: number,
  limits: LaneEditLimits & { readonly snapTargetsSec: readonly number[]; readonly snapToleranceSec: number },
): LaneItemChange {
  const correction = limits.snapTargetsSec.length > 0
    ? snapCorrection(item, edge, deltaSec, limits.snapTargetsSec, limits.snapToleranceSec)
    : 0;
  return applyLaneEdit(item, edge, deltaSec + correction, limits);
}

/** Neighbouring pairs in time order — where a lane offers its boundary controls. */
export function laneBoundaries<T extends TimelineLaneItem>(
  items: readonly T[],
): readonly { readonly before: T; readonly after: T }[] {
  const sorted = [...items].sort((a, b) => a.startSec - b.startSec);
  return sorted.slice(1).map((after, i) => ({ before: sorted[i] as T, after }));
}
