/**
 * ADR-957 §3.26 — the geometry of editing a layer box ON the frame (Figma · CapCut · Canva): what the pointer hits,
 * how the eight handles resize, what a dragged box snaps to, how the arrow keys nudge. Pure, in frame FRACTIONS like
 * the rest of the timeline; the UI only converts pointer pixels in and draws the answer.
 *
 * 🔑 What is hit and what is snapped to is asked of `layersOnScreenAt` — the SAME answer the safe-zone check gives —
 *   so the editor grabs exactly what the viewer sees at that instant (a layer mid-transition is where it is painted).
 * 🔑 Rotation (ADR-957 §3.30, Φ3): pointer motion enters through `toLocalDelta` (the box's own axes, square space —
 *   `rotated-box`), and a resize keeps its anchor fixed ON SCREEN through `toFrameDelta` (`anchoredBox`).
 * 🔑 Side handle = one dimension (a text box re-wraps, its height follows — auto height, `layer-edits`). Corner =
 *   proportional, and returns the scale for the font size. Alt = about the centre.
 *
 * @module lib/media/video-composer/frame-box-edit
 */

import {
  VIDEO_PLATFORM_SPECS,
  type PlatformBox,
  type VideoPlatformId,
} from '@/config/video-platform-specs';
import { pointInPolygon } from '@/lib/geometry/planar-polygon';
import { LAYER_EDIT_LIMITS } from './layer-edits';
import { pointsBounds, toFrameDelta, toLocalDelta } from './rotated-box';
import { sceneLayersOnScreen, type LayerOnScreen } from './layers-on-screen';
import { frameCompositionAt } from './scene-transition';
import { safeZoneApplies, safeZoneCoveredBoxes } from './safe-zone-check';
import { timelineGeometry } from './timeline-timing';
import type { TimelineBox, VideoTimeline } from './timeline-types';

/** A point or a motion in frame fractions. */
export interface FramePoint {
  readonly x: number;
  readonly y: number;
}

// ── Local axes ───────────────────────────────────────────────────────────────

/** The box's own axes live in `rotated-box` (the ONE home of rotation in the square space); re-exported here. */
export { toLocalDelta };

/** Is `point` inside `box` (a box rotated by `rotation` about its centre)? */
export function boxContains(box: TimelineBox, point: FramePoint, rotation = 0, aspect = 1): boolean {
  const centre = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
  const local = toLocalDelta({ x: point.x - centre.x, y: point.y - centre.y }, rotation, aspect);
  return Math.abs(local.x) <= box.w / 2 && Math.abs(local.y) <= box.h / 2;
}

// ── Hit test ─────────────────────────────────────────────────────────────────

/** Every visible layer at `timeSec`, bottom first — the last one is the top-most. */
export function layersOnScreenAt(timeline: VideoTimeline, timeSec: number): readonly LayerOnScreen[] {
  const { width, height } = timelineGeometry(timeline);
  return (frameCompositionAt(timeline, timeSec)?.scenes ?? []).flatMap((on) => sceneLayersOnScreen(on, width / height));
}

/** Is `point` on what `on` covers? A turned layer is hit on its outline (turned, cut by a wipe) — ADR-957 §3.30. */
function onScreenContains(on: LayerOnScreen, point: FramePoint): boolean {
  return on.rotation === 0 ? boxContains(on.box, point) : pointInPolygon(point, on.outline);
}

/** The top-most layer under `point` at `timeSec`, or `null`. */
export function hitTestLayer(timeline: VideoTimeline, timeSec: number, point: FramePoint): LayerOnScreen | null {
  const onScreen = layersOnScreenAt(timeline, timeSec);
  for (let i = onScreen.length - 1; i >= 0; i--) {
    if (onScreenContains(onScreen[i], point)) return onScreen[i];
  }
  return null;
}

// ── Handles ──────────────────────────────────────────────────────────────────

export type BoxHandle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

export const BOX_HANDLES: readonly BoxHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

/** Which way a handle moves each axis: −1 = the near edge, +1 = the far edge, 0 = not at all. */
export function handleSigns(handle: BoxHandle): { readonly sx: -1 | 0 | 1; readonly sy: -1 | 0 | 1 } {
  const sx = handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0;
  const sy = handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0;
  return { sx, sy };
}

export function isCornerHandle(handle: BoxHandle): boolean {
  return handle.length === 2;
}

/** Where a handle sits on its box (frame fractions, `rotation = 0`) — what the UI draws and the pointer grabs. */
export function handlePoint(box: TimelineBox, handle: BoxHandle): FramePoint {
  const { sx, sy } = handleSigns(handle);
  return { x: box.x + (box.w * (sx + 1)) / 2, y: box.y + (box.h * (sy + 1)) / 2 };
}

export interface ResizeOptions {
  /** Resize about the centre (both opposite edges move). */
  readonly alt?: boolean;
  /** Frame width / height. */
  readonly aspect: number;
  /** Box rotation in radians, clockwise on screen (ADR-957 §3.30); absent = 0. */
  readonly rotation?: number;
}

export interface ResizeResult {
  readonly box: TimelineBox;
  /** Uniform scale of a corner drag (multiply the font size by it); 1 for a side handle. */
  readonly scale: number;
}

/** A side of length `size` placed against its anchor: the near edge, the far edge, or the centre. */
function placeSpan(start: number, length: number, size: number, sign: -1 | 0 | 1, alt: boolean): number {
  if (alt) return start + length / 2 - size / 2;
  return sign === -1 ? start + length - size : start;
}

/**
 * The box with sides `w × h`, anchored as the handle says — the opposite edge/corner (or, with Alt, the centre) stays
 * where it is ON SCREEN. Unrotated, the centre moves by `shift` along the frame axes; turned by `rotation`, the same
 * motion happens along the box's own axes, so the centre moves by `toFrameDelta(shift)` instead. An unturned box
 * returns before any of that, keeping its numbers to the bit.
 */
function anchoredBox(
  box: TimelineBox,
  handle: BoxHandle,
  size: { readonly w: number; readonly h: number },
  alt: boolean,
  turn: { readonly rotation: number; readonly aspect: number },
): TimelineBox {
  const { w, h } = size;
  const { sx, sy } = handleSigns(handle);
  const x = sx === 0 ? box.x + (box.w - w) / 2 : placeSpan(box.x, box.w, w, sx, alt);
  const y = sy === 0 ? box.y + (box.h - h) / 2 : placeSpan(box.y, box.h, h, sy, alt);
  if (turn.rotation === 0) return { x, y, w, h };
  const shift = { x: x + w / 2 - (box.x + box.w / 2), y: y + h / 2 - (box.y + box.h / 2) };
  const turned = toFrameDelta(shift, turn.rotation, turn.aspect);
  return { x: x + turned.x - shift.x, y: y + turned.y - shift.y, w, h };
}

/** Snapping judges the unturned edges until Φ3 Κ5 (the guides go to the turned outline's bounds — Figma). */
const UNTURNED = { rotation: 0, aspect: 1 } as const;

/** The scale a corner drag asks for: the motion projected on the box diagonal, in a square space. */
function cornerScale(box: TimelineBox, local: FramePoint, handle: BoxHandle, opts: ResizeOptions): number {
  const { sx, sy } = handleSigns(handle);
  const wa = box.w * opts.aspect;
  const along = (sx * local.x * opts.aspect * wa + sy * local.y * box.h) / (wa * wa + box.h * box.h);
  const min = LAYER_EDIT_LIMITS.minBoxSide / Math.min(box.w, box.h);
  return Math.max(min, 1 + along * (opts.alt ? 2 : 1));
}

/** The box `start` after dragging `handle` by `delta` (frame fractions, from the press). */
export function resizeBox(start: TimelineBox, handle: BoxHandle, delta: FramePoint, opts: ResizeOptions): ResizeResult {
  const turn = { rotation: opts.rotation ?? 0, aspect: opts.aspect };
  const local = toLocalDelta(delta, turn.rotation, turn.aspect);
  const alt = opts.alt ?? false;
  if (isCornerHandle(handle)) {
    const scale = cornerScale(start, local, handle, opts);
    return { box: anchoredBox(start, handle, { w: start.w * scale, h: start.h * scale }, alt, turn), scale };
  }
  const { sx, sy } = handleSigns(handle);
  const grow = alt ? 2 : 1;
  const min = LAYER_EDIT_LIMITS.minBoxSide;
  const w = sx === 0 ? start.w : Math.max(min, start.w + sx * local.x * grow);
  const h = sy === 0 ? start.h : Math.max(min, start.h + sy * local.y * grow);
  return { box: anchoredBox(start, handle, { w, h }, alt, turn), scale: 1 };
}

// ── Snapping ─────────────────────────────────────────────────────────────────

/** Lines a box edge or centre may snap to, per axis (frame fractions). */
export interface SnapLines {
  readonly x: readonly number[];
  readonly y: readonly number[];
}

/** A guide the UI draws while a box is snapped: a vertical (`x`) or horizontal (`y`) line. */
export interface SnapGuide {
  readonly axis: 'x' | 'y';
  readonly at: number;
}

export interface SnapResult {
  readonly box: TimelineBox;
  readonly guides: readonly SnapGuide[];
  /** As `ResizeResult.scale`, after a corner snapped. */
  readonly scale: number;
}

const FRAME_LINES = [0, 0.5, 1] as const;

function edgesOf(box: TimelineBox | PlatformBox, axis: 'x' | 'y'): readonly number[] {
  const start = axis === 'x' ? box.x : box.y;
  const size = axis === 'x' ? box.w : box.h;
  return [start, start + size / 2, start + size];
}

export interface SnapLinesInput {
  readonly timeline: VideoTimeline;
  readonly timeSec: number;
  /** The platforms whose safe zones are snap targets (only those that apply to the timeline's aspect). */
  readonly platforms: readonly VideoPlatformId[];
  /** The layer being edited — it never snaps to itself. */
  readonly exclude: { readonly sceneId: string; readonly layerId: string };
}

/** Frame edges and centre · the inner edges of the platform UI areas · the edges and centres of the other layers. */
export function snapLinesAt(input: SnapLinesInput): SnapLines {
  const { timeline, exclude } = input;
  const zones = input.platforms
    .map((id) => VIDEO_PLATFORM_SPECS[id].safeZone)
    .filter((zone) => safeZoneApplies(zone, timeline))
    .flatMap(safeZoneCoveredBoxes);
  const others = layersOnScreenAt(timeline, input.timeSec)
    .filter((on) => !(on.sceneId === exclude.sceneId && on.layer.id === exclude.layerId))
    .map((on) => (on.rotation === 0 ? on.box : pointsBounds(on.outline)));
  const boxes = [...zones, ...others];
  return {
    x: [...FRAME_LINES, ...boxes.flatMap((box) => edgesOf(box, 'x'))],
    y: [...FRAME_LINES, ...boxes.flatMap((box) => edgesOf(box, 'y'))],
  };
}

interface AxisSnap {
  /** How far the snapped value moves. */
  readonly shift: number;
  readonly at: number;
}

/** The nearest line within `threshold` of any candidate value. */
function nearestSnap(values: readonly number[], lines: readonly number[], threshold: number): AxisSnap | null {
  let best: AxisSnap | null = null;
  for (let index = 0; index < values.length; index++) {
    for (const at of lines) {
      const shift = at - values[index];
      if (Math.abs(shift) > threshold) continue;
      if (best === null || Math.abs(shift) < Math.abs(best.shift)) best = { shift, at };
    }
  }
  return best;
}

/** A MOVED box: its left/centre/right and top/middle/bottom snap, each axis on its own. */
export function snapMovedBox(box: TimelineBox, lines: SnapLines, threshold: number): SnapResult {
  const sx = nearestSnap(edgesOf(box, 'x'), lines.x, threshold);
  const sy = nearestSnap(edgesOf(box, 'y'), lines.y, threshold);
  const guides: SnapGuide[] = [];
  if (sx) guides.push({ axis: 'x', at: sx.at });
  if (sy) guides.push({ axis: 'y', at: sy.at });
  return { box: { ...box, x: box.x + (sx?.shift ?? 0), y: box.y + (sy?.shift ?? 0) }, guides, scale: 1 };
}

/** The value of the edge a handle drags, along one axis. */
function draggedEdge(box: TimelineBox, axis: 'x' | 'y', sign: -1 | 1): number {
  const [near, , far] = edgesOf(box, axis);
  return sign === 1 ? far : near;
}

/**
 * A RESIZED box: only the edges the handle drags snap. A corner keeps its proportion — the axis that snaps closer
 * decides the scale, the other follows (Figma).
 */
export function snapResizedBox(
  resized: ResizeResult,
  start: TimelineBox,
  handle: BoxHandle,
  lines: SnapLines,
  threshold: number,
  alt = false,
): SnapResult {
  const { sx, sy } = handleSigns(handle);
  const box = resized.box;
  const snapX = sx === 0 ? null : nearestSnap([draggedEdge(box, 'x', sx)], lines.x, threshold);
  const snapY = sy === 0 ? null : nearestSnap([draggedEdge(box, 'y', sy)], lines.y, threshold);
  const grow = alt ? 2 : 1;
  if (isCornerHandle(handle)) {
    const useX = snapX !== null && (snapY === null || Math.abs(snapX.shift) <= Math.abs(snapY.shift));
    const snap = useX ? snapX : snapY;
    if (!snap) return { ...resized, guides: [] };
    const size = useX ? box.w + sx * snap.shift * grow : box.h + sy * snap.shift * grow;
    const scale = Math.max(LAYER_EDIT_LIMITS.minBoxSide, size) / (useX ? start.w : start.h);
    const snapped = anchoredBox(start, handle, { w: start.w * scale, h: start.h * scale }, alt, UNTURNED);
    return { box: snapped, guides: [{ axis: useX ? 'x' : 'y', at: snap.at }], scale };
  }
  const w = snapX ? Math.max(LAYER_EDIT_LIMITS.minBoxSide, box.w + sx * snapX.shift * grow) : box.w;
  const h = snapY ? Math.max(LAYER_EDIT_LIMITS.minBoxSide, box.h + sy * snapY.shift * grow) : box.h;
  const guides: SnapGuide[] = [];
  if (snapX) guides.push({ axis: 'x', at: snapX.at });
  if (snapY) guides.push({ axis: 'y', at: snapY.at });
  return { box: anchoredBox(start, handle, { w, h }, alt, UNTURNED), guides, scale: 1 };
}

// ── Nudge ────────────────────────────────────────────────────────────────────

/** Pixels of the OUTPUT video per arrow press; Shift multiplies (Figma · Illustrator: ×10). */
export const NUDGE = { stepPx: 1, shiftMultiplier: 10 } as const;

/** The box moved by one arrow press: `direction` components in {−1, 0, 1}, one output-video pixel (×10 with Shift). */
export function nudgeBox(
  box: TimelineBox,
  direction: FramePoint,
  timeline: VideoTimeline,
  shift = false,
): TimelineBox {
  const { width, height } = timelineGeometry(timeline);
  const px = NUDGE.stepPx * (shift ? NUDGE.shiftMultiplier : 1);
  return { ...box, x: box.x + (direction.x * px) / width, y: box.y + (direction.y * px) / height };
}
