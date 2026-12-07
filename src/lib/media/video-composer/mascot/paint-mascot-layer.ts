/**
 * ADR-956 Ε5 · Δ42 · ADR-957 §3.32 — painter of the mascot layer: the layer's character (`mascot-characters`) on the
 * shared skeleton (`mascot-rig`), in the pose of the instant (`mascot-pose`), fitted into the layer box, coloured from
 * the layer palette. ONE painter for every character: it reads the skeleton, never a particular character.
 *
 * 🔑 Called from the ONE frame painter (`render-timeline-frame`), so preview and export are the same frame (Δ20α).
 * 🔑 Synchronous, no assets: a character is vector shapes, so nothing has to be loaded before the first frame.
 *
 * @module lib/media/video-composer/mascot/paint-mascot-layer
 */

import { parseHex } from '@/lib/color/hex-parse';
import { degToRad } from '@/lib/geometry/angle';
import type { PixelBox } from '../paint-layers';
import type { MascotPalette, TimelineCanvasContext, TimelineMascotLayer } from '../timeline-types';
import { mascotCharacterOf } from './mascot-characters';
import { mascotPhaseOf, mascotPoseAt, type MascotPose } from './mascot-pose';
import {
  MASCOT_EYE_REFERENCE_RADIUS,
  type MascotBone,
  type MascotEye,
  type MascotInk,
  type MascotLimb,
  type MascotPoint,
  type MascotRig,
  type MascotShape,
  type MascotView,
} from './mascot-rig';

const PUPIL = '#141821';
const EYE_WHITE = '#ffffff';
/**
 * The drawing of an eye: radii as fractions of the eye's radius, offsets in units of an eye of
 * `MASCOT_EYE_REFERENCE_RADIUS` (scaled per eye in `paintEye`).
 */
const EYE_GEOMETRY = {
  pupilRadius: 0.48,
  glintRadius: 0.16,
  pupilDx: 2,
  pupilDy: 1,
  glintDx: 4,
  glintDy: -3,
} as const;
/** `primary-shade` = the primary colour darkened by this factor (the owl sketch's `brightness(.8)`). */
const SHADE_FACTOR = 0.8;

/** Fill/stroke colour of an ink role for this palette. */
export function resolveMascotInk(ink: MascotInk, palette: MascotPalette): string {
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

function paintShape(ctx: TimelineCanvasContext, shape: MascotShape, palette: MascotPalette): void {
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
    ctx.fillStyle = resolveMascotInk(shape.fill, palette);
    if (outline) ctx.fill(outline);
    else ctx.fill();
  }
  if (shape.stroke) {
    ctx.strokeStyle = resolveMascotInk(shape.stroke.ink, palette);
    ctx.lineWidth = shape.stroke.width;
    ctx.lineCap = shape.stroke.round ? 'round' : 'butt';
    ctx.lineJoin = shape.stroke.join ?? 'miter';
    if (outline) ctx.stroke(outline);
    else ctx.stroke();
  }
  ctx.restore();
}

function paintShapes(ctx: TimelineCanvasContext, shapes: readonly MascotShape[], palette: MascotPalette): void {
  for (const shape of shapes) paintShape(ctx, shape, palette);
}

/** Turn by `deg` and squash vertically by `scaleY`, both about `pivot`. */
function aboutPivot(ctx: TimelineCanvasContext, pivot: MascotPoint, deg: number, scaleY = 1): void {
  ctx.translate(pivot.x, pivot.y);
  if (deg) ctx.rotate(degToRad(deg));
  if (scaleY !== 1) ctx.scale(1, scaleY);
  ctx.translate(-pivot.x, -pivot.y);
}

function paintBone(ctx: TimelineCanvasContext, bone: MascotBone, palette: MascotPalette, deg: number, scaleY = 1): void {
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

/**
 * White, pupil and highlight; the lid squashes the whole eye, the gaze moves pupil and highlight only.
 * 🔑 Offsets and gaze scale with the eye (`s`). For the reference eye `s` is exactly 1 and the order of the sums is
 * `(x + dx·s) + gaze·s`, the same as before the scaling — so that eye paints bit-identically.
 */
function paintEye(ctx: TimelineCanvasContext, eye: MascotEye, pose: MascotPose): void {
  const { x, y } = eye.centre;
  const s = eye.radius / MASCOT_EYE_REFERENCE_RADIUS;
  const g = EYE_GEOMETRY;
  ctx.save();
  aboutPivot(ctx, eye.centre, 0, pose.eyeOpen);
  disc(ctx, x, y, eye.radius, EYE_WHITE);
  disc(ctx, x + g.pupilDx * s + pose.gazeX * s, y + g.pupilDy * s, eye.radius * g.pupilRadius, PUPIL);
  disc(ctx, x + g.glintDx * s + pose.gazeX * s, y + g.glintDy * s, eye.radius * g.glintRadius, EYE_WHITE);
  ctx.restore();
}

function paintHead(ctx: TimelineCanvasContext, head: MascotRig['head'], pose: MascotPose, palette: MascotPalette): void {
  ctx.save();
  ctx.translate(0, pose.headLift);
  aboutPivot(ctx, head.pivot, pose.headTurnDeg);
  paintShapes(ctx, head.under, palette);
  for (const eye of head.eyes) paintEye(ctx, eye, pose);
  paintShapes(ctx, head.upperMouth, palette);
  paintBone(ctx, head.lowerMouth, palette, 0, pose.mouthOpen);
  paintShapes(ctx, head.over, palette);
  ctx.restore();
}

/** The limbs in paint order (left before right), each with the pose angle that turns it. */
const LIMBS: readonly MascotLimb[] = ['limbLeft', 'limbRight'];
const LIMB_ANGLE = { limbLeft: 'limbLeftDeg', limbRight: 'limbRightDeg' } as const satisfies Readonly<Record<MascotLimb, keyof MascotPose>>;

function paintLimb(ctx: TimelineCanvasContext, rig: MascotRig, limb: MascotLimb, pose: MascotPose, palette: MascotPalette): void {
  paintBone(ctx, rig[limb], palette, pose[LIMB_ANGLE[limb]]);
}

/** Fits a character's frame (`view`) into `box`, whole and centred, keeping its proportions. */
export function mascotFitInBox(view: MascotView, box: PixelBox): { readonly scale: number; readonly x: number; readonly y: number } {
  const scale = Math.min(box.w / view.w, box.h / view.h);
  return {
    scale,
    x: box.x + (box.w - view.w * scale) / 2 - view.x * scale,
    y: box.y + (box.h - view.h * scale) / 2 - view.y * scale,
  };
}

/**
 * Paints the mascot layer at `sceneSec` (seconds of its scene) into `box` (pixels). A character outside the vocabulary
 * (a stored timeline is data) paints NOTHING — never a stand-in, which would put a platform character in a client's
 * video (Δ42α).
 */
export function paintMascotLayer(ctx: TimelineCanvasContext, layer: TimelineMascotLayer, box: PixelBox, sceneSec: number): void {
  const character = mascotCharacterOf(layer.character);
  if (!character) return;
  const rig = character.rig;
  const pose = mascotPoseAt(sceneSec, layer.startSec ?? 0, layer.speech ?? [], mascotPhaseOf(layer.id));
  const fit = mascotFitInBox(rig.view, box);
  ctx.save();
  ctx.translate(fit.x, fit.y);
  ctx.scale(fit.scale, fit.scale);
  paintShapes(ctx, rig.base, layer.palette);
  const behind = rig.limbsBehindBody ?? [];
  for (const limb of LIMBS) if (behind.includes(limb)) paintLimb(ctx, rig, limb, pose, layer.palette);
  paintBone(ctx, rig.body, layer.palette, 0, pose.breath);
  for (const limb of LIMBS) if (!behind.includes(limb)) paintLimb(ctx, rig, limb, pose, layer.palette);
  paintHead(ctx, rig.head, pose, layer.palette);
  ctx.restore();
}
