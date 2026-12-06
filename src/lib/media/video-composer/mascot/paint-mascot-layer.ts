/**
 * ADR-956 Ε5 · ADR-957 §3.32 — painter of the mascot layer: the flat owl (`owl-rig`) in the pose of the instant
 * (`owl-pose`), fitted into the layer box, coloured from the layer palette.
 *
 * 🔑 Called from the ONE frame painter (`render-timeline-frame`), so preview and export are the same frame (Δ20α).
 * 🔑 Synchronous, no assets: the owl is vector shapes, so nothing has to be loaded before the first frame.
 *
 * @module lib/media/video-composer/mascot/paint-mascot-layer
 */

import { parseHex } from '@/lib/color/hex-parse';
import { degToRad } from '@/lib/geometry/angle';
import type { PixelBox } from '../paint-layers';
import type { MascotPalette, TimelineCanvasContext, TimelineMascotLayer } from '../timeline-types';
import { NESTOR_OWL_RIG, OWL_VIEW, type OwlBone, type OwlEye, type OwlInk, type OwlPoint, type OwlShape } from './owl-rig';
import { owlPhaseOf, owlPoseAt, type OwlPose } from './owl-pose';

const PUPIL = '#141821';
const EYE_WHITE = '#ffffff';
/** The wings are the primary colour darkened by this factor (the sketch's `brightness(.8)`). */
const SHADE_FACTOR = 0.8;

/** Fill/stroke colour of an ink role for this palette. */
export function resolveOwlInk(ink: OwlInk, palette: MascotPalette): string {
  if (typeof ink === 'object') return ink.fixed;
  if (ink === 'secondary') return palette.secondary;
  if (ink === 'primary') return palette.primary;
  const rgb = parseHex(palette.primary);
  if (!rgb) return palette.primary;
  const shade = (channel: number) => Math.round(channel * SHADE_FACTOR);
  return `rgb(${shade(rgb.r)}, ${shade(rgb.g)}, ${shade(rgb.b)})`;
}

const pathCache = new Map<string, Path2D>();

function pathOf(d: string): Path2D {
  let cached = pathCache.get(d);
  if (!cached) {
    cached = new Path2D(d);
    pathCache.set(d, cached);
  }
  return cached;
}

function paintShape(ctx: TimelineCanvasContext, shape: OwlShape, palette: MascotPalette): void {
  ctx.save();
  if (shape.opacity !== undefined) ctx.globalAlpha *= shape.opacity;
  const g = shape.geometry;
  let outline: Path2D | null = null;
  if (g.kind === 'path') outline = pathOf(g.d);
  else {
    ctx.beginPath();
    ctx.ellipse(g.cx, g.cy, g.rx, g.ry, degToRad(g.turnDeg ?? 0), 0, 2 * Math.PI);
  }
  if (shape.fill) {
    ctx.fillStyle = resolveOwlInk(shape.fill, palette);
    if (outline) ctx.fill(outline);
    else ctx.fill();
  }
  if (shape.stroke) {
    ctx.strokeStyle = resolveOwlInk(shape.stroke.ink, palette);
    ctx.lineWidth = shape.stroke.width;
    ctx.lineCap = shape.stroke.round ? 'round' : 'butt';
    if (outline) ctx.stroke(outline);
    else ctx.stroke();
  }
  ctx.restore();
}

function paintShapes(ctx: TimelineCanvasContext, shapes: readonly OwlShape[], palette: MascotPalette): void {
  for (const shape of shapes) paintShape(ctx, shape, palette);
}

/** Turn by `deg` and squash vertically by `scaleY`, both about `pivot`. */
function aboutPivot(ctx: TimelineCanvasContext, pivot: OwlPoint, deg: number, scaleY = 1): void {
  ctx.translate(pivot.x, pivot.y);
  if (deg) ctx.rotate(degToRad(deg));
  if (scaleY !== 1) ctx.scale(1, scaleY);
  ctx.translate(-pivot.x, -pivot.y);
}

function paintBone(ctx: TimelineCanvasContext, bone: OwlBone, palette: MascotPalette, deg: number, scaleY = 1): void {
  ctx.save();
  aboutPivot(ctx, bone.pivot, deg, scaleY);
  paintShapes(ctx, bone.shapes, palette);
  ctx.restore();
}

function disc(ctx: TimelineCanvasContext, x: number, y: number, r: number, colour: string): void {
  ctx.beginPath();
  ctx.ellipse(x, y, r, r, 0, 0, 2 * Math.PI);
  ctx.fillStyle = colour;
  ctx.fill();
}

/** White, pupil and highlight; the lid squashes the whole eye, the gaze moves pupil and highlight only. */
function paintEye(ctx: TimelineCanvasContext, eye: OwlEye, pose: OwlPose): void {
  const { x, y } = eye.centre;
  ctx.save();
  aboutPivot(ctx, eye.centre, 0, pose.eyeOpen);
  disc(ctx, x, y, eye.radius, EYE_WHITE);
  disc(ctx, x + 2 + pose.gazeX, y + 1, eye.radius * 0.48, PUPIL);
  disc(ctx, x + 4 + pose.gazeX, y - 3, eye.radius * 0.16, EYE_WHITE);
  ctx.restore();
}

function paintHead(ctx: TimelineCanvasContext, pose: OwlPose, palette: MascotPalette): void {
  const head = NESTOR_OWL_RIG.head;
  ctx.save();
  ctx.translate(0, pose.headLift);
  aboutPivot(ctx, head.pivot, pose.headTurnDeg);
  paintShapes(ctx, head.under, palette);
  for (const eye of head.eyes) paintEye(ctx, eye, pose);
  paintShapes(ctx, head.upperBeak, palette);
  paintBone(ctx, head.lowerBeak, palette, 0, pose.beakOpen);
  paintShapes(ctx, head.over, palette);
  ctx.restore();
}

/** Fits the owl's frame (`OWL_VIEW`) into `box`, whole and centred, keeping its proportions. */
export function owlFitInBox(box: PixelBox): { readonly scale: number; readonly x: number; readonly y: number } {
  const scale = Math.min(box.w / OWL_VIEW.w, box.h / OWL_VIEW.h);
  return {
    scale,
    x: box.x + (box.w - OWL_VIEW.w * scale) / 2 - OWL_VIEW.x * scale,
    y: box.y + (box.h - OWL_VIEW.h * scale) / 2 - OWL_VIEW.y * scale,
  };
}

/** Paints the mascot layer at `sceneSec` (seconds of its scene) into `box` (pixels). */
export function paintMascotLayer(ctx: TimelineCanvasContext, layer: TimelineMascotLayer, box: PixelBox, sceneSec: number): void {
  const pose = owlPoseAt(sceneSec, layer.startSec ?? 0, layer.speech ?? [], owlPhaseOf(layer.id));
  const fit = owlFitInBox(box);
  const rig = NESTOR_OWL_RIG;
  ctx.save();
  ctx.translate(fit.x, fit.y);
  ctx.scale(fit.scale, fit.scale);
  paintShapes(ctx, rig.base, layer.palette);
  paintBone(ctx, rig.body, layer.palette, 0, pose.breath);
  paintBone(ctx, rig.wingLeft, layer.palette, pose.wingLeftDeg);
  paintBone(ctx, rig.wingRight, layer.palette, pose.wingRightDeg);
  paintHead(ctx, pose, layer.palette);
  ctx.restore();
}
