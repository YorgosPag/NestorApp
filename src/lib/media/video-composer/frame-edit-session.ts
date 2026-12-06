/**
 * ADR-957 §3.27 — ONE pointer or keyboard gesture on a layer of the frame, as pure algebra: where the pointer is in
 * the frame, what a drag from the press to now does to the box (move · side · corner, snapped), and the change it
 * proposes to the layer's STORED values (`LayerEdit`). The overlay only converts pixels in and draws the answer; the
 * editor records the change once, when the gesture ends (one gesture = one undo step).
 *
 * 🔑 The pointer works on what the viewer SEES (`LayerOnScreen.box`: the layer's animation and the scene's look
 *   applied); the change is written to the layer's OWN box. Both are related by an axis-aligned scale + offset (enter
 *   and exit animations, slide/zoom of a scene), so the mapping back is exact (`toBaseBox`). Inside a scene
 *   transition a wipe may clip the box ⇒ the editor does not offer editing there (`isInSceneTransition`).
 * 🔑 A corner keeps the proportion and scales the font size with it (Figma · Canva): the text grows with its box.
 * 🔑 Snapping in frame fractions; the threshold comes in from the UI (a few CSS pixels / the overlay size), so it
 *   feels the same at any zoom. Shift on a move = one axis only (Figma). Snapping can be suspended by the caller.
 * 🔑 ADR-957 §3.30 Π5–Π7: a TURNED layer moves and resizes along its own axes and snaps with its turned bounds; the
 *   handle above it turns it about its centre (`rotation-snap`: relative to the press, Ε5 magnet · Shift 15° · Ctrl free).
 *
 * @module lib/media/video-composer/frame-edit-session
 */

import { degToRad, normalizeAngleDegSigned } from '@/lib/geometry/angle';
import {
  nudgeBox,
  resizeBox,
  snapMovedBox,
  snapResizedBox,
  type BoxHandle,
  type BoxTurn,
  type FramePoint,
  type SnapGuide,
  type SnapLines,
} from './frame-box-edit';
import type { LayerEdit } from './layer-edits';
import type { LayerOnScreen } from './layers-on-screen';
import { pointerTurnDeg, rotationSnapMode, snapLayerRotationDeg, squareOffset } from './rotation-snap';
import { timelineGeometry } from './timeline-timing';
import type { TimelineBox, VideoTimeline } from './timeline-types';

/** A gesture started on a layer: the layer as it was on screen at the press, and the press point. */
export type FrameEditGesture =
  | { readonly kind: 'move'; readonly target: LayerOnScreen; readonly from: FramePoint }
  | { readonly kind: 'resize'; readonly target: LayerOnScreen; readonly from: FramePoint; readonly handle: BoxHandle }
  | { readonly kind: 'rotate'; readonly target: LayerOnScreen; readonly from: FramePoint };

export interface GestureContext {
  /** Snap targets at the press (`snapLinesAt`), or `null` while snapping is suspended. */
  readonly lines: SnapLines | null;
  /** Snap distance in frame fractions. */
  readonly threshold: number;
  /** Frame width / height. */
  readonly aspect: number;
  /** Move: one axis only. */
  readonly shift: boolean;
  /** Resize about the centre. */
  readonly alt: boolean;
  /** Ctrl/⌘ held: no snapping at all (also of a turn — Ε5). Absent = false. */
  readonly suspend?: boolean;
}

export interface GestureFrame {
  /** The box on screen now — what the overlay draws. */
  readonly screenBox: TimelineBox;
  /** Its turn on screen now, radians clockwise (the overlay turns the frame by it). */
  readonly rotation: number;
  /** A turn gesture: the angle being set, degrees in (−180, 180] — the readout next to the handle. */
  readonly turnDeg?: number;
  /** Snap guides to draw. */
  readonly guides: readonly SnapGuide[];
  /** The change to the layer's stored values. */
  readonly edit: LayerEdit;
}

/** The pointer as a point of the frame (fractions; outside the frame ⇒ below 0 or above 1, never clamped). */
export function framePointAt(rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>, clientX: number, clientY: number): FramePoint {
  return {
    x: rect.width > 0 ? (clientX - rect.left) / rect.width : 0,
    y: rect.height > 0 ? (clientY - rect.top) / rect.height : 0,
  };
}

/** One axis of the screen ↔ own-box relation: `screen = base · scale + offset`. A zero-size side ⇒ identity. */
function axisMap(screenStart: number, screenSize: number, baseStart: number, baseSize: number) {
  const scale = baseSize > 0 && screenSize > 0 ? screenSize / baseSize : 1;
  return { scale, offset: screenStart - baseStart * scale };
}

/** A box drawn on screen → the layer's own box that paints there (inverse of the animation + scene look). */
export function toBaseBox(target: LayerOnScreen, screen: TimelineBox): TimelineBox {
  const base = target.layer.box;
  const mx = axisMap(target.box.x, target.box.w, base.x, base.w);
  const my = axisMap(target.box.y, target.box.h, base.y, base.h);
  return {
    x: (screen.x - mx.offset) / mx.scale,
    y: (screen.y - my.offset) / my.scale,
    w: screen.w / mx.scale,
    h: screen.h / my.scale,
  };
}

/** The proposed change: the own box, and for a text layer resized by a corner, the font size scaled with it. */
function editOf(target: LayerOnScreen, screen: TimelineBox, scale: number): LayerEdit {
  const box = toBaseBox(target, screen);
  const { layer } = target;
  if (layer.kind === 'text' && scale !== 1) return { box, fontSize: layer.fontSize * scale };
  return { box };
}

function movedDelta(from: FramePoint, to: FramePoint, shift: boolean): FramePoint {
  const delta = { x: to.x - from.x, y: to.y - from.y };
  if (!shift) return delta;
  return Math.abs(delta.x) >= Math.abs(delta.y) ? { x: delta.x, y: 0 } : { x: 0, y: delta.y };
}

const turnOf = (target: LayerOnScreen, ctx: GestureContext): BoxTurn => ({ rotation: target.rotation, aspect: ctx.aspect });

function moveFrame(gesture: Extract<FrameEditGesture, { kind: 'move' }>, to: FramePoint, ctx: GestureContext): GestureFrame {
  const start = gesture.target.box;
  const delta = movedDelta(gesture.from, to, ctx.shift);
  const moved = { ...start, x: start.x + delta.x, y: start.y + delta.y };
  const snapped = ctx.lines
    ? snapMovedBox(moved, ctx.lines, ctx.threshold, turnOf(gesture.target, ctx))
    : { box: moved, guides: [] };
  // Shift locks an axis: a snap must not move the box along the locked one.
  const box = ctx.shift
    ? { ...snapped.box, x: delta.x === 0 ? start.x : snapped.box.x, y: delta.y === 0 ? start.y : snapped.box.y }
    : snapped.box;
  const guides = snapped.guides.filter((g) => !ctx.shift || (g.axis === 'x' ? delta.x !== 0 : delta.y !== 0));
  return { screenBox: box, rotation: gesture.target.rotation, guides, edit: editOf(gesture.target, box, 1) };
}

function resizeFrame(gesture: Extract<FrameEditGesture, { kind: 'resize' }>, to: FramePoint, ctx: GestureContext): GestureFrame {
  const { target } = gesture;
  const start = target.box;
  const delta = { x: to.x - gesture.from.x, y: to.y - gesture.from.y };
  const resized = resizeBox(start, gesture.handle, delta, { aspect: ctx.aspect, alt: ctx.alt, rotation: target.rotation });
  const snapped = ctx.lines
    ? snapResizedBox(resized, start, gesture.handle, ctx.lines, ctx.threshold, ctx.alt, turnOf(target, ctx))
    : { ...resized, guides: [] };
  const edit = editOf(target, snapped.box, snapped.scale);
  return { screenBox: snapped.box, rotation: target.rotation, guides: snapped.guides, edit };
}

/** The stored turn of a layer, degrees (absent = 0). */
const storedTurnDeg = (target: LayerOnScreen): number => target.layer.rotation ?? 0;

/**
 * A turn about the box centre: the stored angle + how far the pointer went round the centre SINCE THE PRESS, snapped
 * by Ε5. The magnet's pull is the snap threshold along the pointer's circle, in the square space (frame-height units).
 */
function rotateFrame(gesture: Extract<FrameEditGesture, { kind: 'rotate' }>, to: FramePoint, ctx: GestureContext): GestureFrame {
  const { target } = gesture;
  const box = target.box;
  const centre = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
  const raw = storedTurnDeg(target) + pointerTurnDeg(centre, gesture.from, to, ctx.aspect);
  const offset = squareOffset(to, centre, ctx.aspect);
  const pull = { pullAlongArc: ctx.threshold * Math.min(ctx.aspect, 1), radius: Math.hypot(offset.x, offset.y) };
  const mode = rotationSnapMode({ shift: ctx.shift, suspend: ctx.suspend ?? false });
  const turnDeg = snapLayerRotationDeg(raw, mode, pull);
  return { screenBox: box, rotation: degToRad(turnDeg), turnDeg, guides: [], edit: { rotation: turnDeg } };
}

/** The gesture from its press to the pointer at `to`. */
export function gestureFrameAt(gesture: FrameEditGesture, to: FramePoint, ctx: GestureContext): GestureFrame {
  if (gesture.kind === 'move') return moveFrame(gesture, to, ctx);
  return gesture.kind === 'resize' ? resizeFrame(gesture, to, ctx) : rotateFrame(gesture, to, ctx);
}

/** Keyboard turn of a layer (`[` / `]`): the stored angle + `stepDeg`, wrapped to (−180, 180] — one history step. */
export function turnLayerEdit(target: LayerOnScreen, stepDeg: number): LayerEdit {
  return { rotation: normalizeAngleDegSigned(storedTurnDeg(target) + stepDeg) };
}

/** Arrow-key nudge of a layer on screen: one output-video pixel (×10 with Shift), written to its own box. */
export function nudgeLayerEdit(
  target: LayerOnScreen,
  direction: FramePoint,
  timeline: VideoTimeline,
  shift: boolean,
): LayerEdit {
  return { box: toBaseBox(target, nudgeBox(target.box, direction, timeline, shift)) };
}

/** Frame width / height, for `GestureContext.aspect`. */
export function frameAspect(timeline: VideoTimeline): number {
  const { width, height } = timelineGeometry(timeline);
  return height > 0 ? width / height : 1;
}

/**
 * Tab order of the layers on screen, the way a layers panel lists them (Figma: top-most first, Tab = next below):
 * the layer after `currentKey`, wrapping; `step` −1 = Shift+Tab. No current (or gone) ⇒ the first (Tab) or the last
 * (Shift+Tab) of that order. Empty ⇒ `null`. `wrap: false` ⇒ past the end of the order is `null` too: the frame
 * editor lets Tab LEAVE there, so the keyboard is never trapped in the frame (WCAG 2.1.2).
 */
export function cycleLayerOnScreen(
  onScreen: readonly LayerOnScreen[],
  currentKey: string | null,
  step: 1 | -1,
  keyOf: (on: LayerOnScreen) => string,
  wrap = true,
): LayerOnScreen | null {
  const order = [...onScreen].reverse();
  if (order.length === 0) return null;
  const index = currentKey === null ? -1 : order.findIndex((on) => keyOf(on) === currentKey);
  if (index === -1) return step === 1 ? order[0] : order[order.length - 1];
  const next = index + step;
  if (!wrap && (next < 0 || next >= order.length)) return null;
  return order[(next + order.length) % order.length];
}
