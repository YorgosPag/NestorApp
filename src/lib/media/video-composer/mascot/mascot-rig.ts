/**
 * ADR-956 Δ42(β) · Ε5 — the ONE skeleton every mascot shares: which parts move as one (bones), about which pivot,
 * and in which paint order. A character is only DATA on this skeleton (its shapes + its `view`), never a second
 * motion: the pose (`mascot-pose.ts`) and the painter (`paint-mascot-layer.ts`) know the skeleton, not the character.
 * (Same split as skeletal animation tools — Spine/Rive: one skeleton, many skins.)
 *
 * 🔑 Pure types + two pure geometry constructors (`mascotPath` · `mascotCircle`) + the eye's reference radius, no canvas. Coordinates are the character's own units; `view` is its bounding frame inside them,
 * which the painter fits into the layer box.
 * 🔑 Colour is a ROLE, never a value: `primary` / `secondary` come from the layer's palette (ADR-956 Δ16 · Δ42β),
 * so the same character wears any company's colours. A `fixed` ink keeps its own colour.
 *
 * @module lib/media/video-composer/mascot/mascot-rig
 */

/** Where a shape takes its colour from: the layer palette (two roles + a shade of the first) or a fixed colour. */
export type MascotInk = 'primary' | 'secondary' | 'primary-shade' | { readonly fixed: string };

export type MascotGeometry =
  | { readonly kind: 'path'; readonly d: string }
  | { readonly kind: 'ellipse'; readonly cx: number; readonly cy: number; readonly rx: number; readonly ry: number; readonly turnDeg?: number };

/** A path shape, in SVG path syntax — the ONE constructor every character uses (no per-character copy). */
export const mascotPath = (d: string): MascotGeometry => ({ kind: 'path', d });

/** A circle, as the ellipse with equal radii. */
export const mascotCircle = (cx: number, cy: number, r: number): MascotGeometry => ({ kind: 'ellipse', cx, cy, rx: r, ry: r });

export interface MascotStroke {
  readonly ink: MascotInk;
  readonly width: number;
  readonly round?: boolean;
  /** Canvas `lineJoin` of this stroke; absent ⇒ `'miter'` (today's behaviour, the canvas default). */
  readonly join?: 'miter' | 'round' | 'bevel';
}

export interface MascotShape {
  readonly geometry: MascotGeometry;
  readonly fill?: MascotInk;
  readonly stroke?: MascotStroke;
  /** 0…1; absent ⇒ 1. */
  readonly opacity?: number;
}

export interface MascotPoint {
  readonly x: number;
  readonly y: number;
}

/** A part that moves as one, about its pivot. */
export interface MascotBone {
  readonly pivot: MascotPoint;
  readonly shapes: readonly MascotShape[];
}

/** One eye: white disc, pupil and highlight are drawn from these numbers so the gaze can move the pupil alone. */
export interface MascotEye {
  readonly centre: MascotPoint;
  readonly radius: number;
}

/**
 * The eye radius the eye's offsets and the gaze (`MascotPose.gazeX`) are written for: every eye scales them by
 * `radius / MASCOT_EYE_REFERENCE_RADIUS`, so a smaller eye looks around as much as a bigger one, in proportion
 * (the normalised eye parameters of Live2D/Rive). 24 = the owl's eye, where the numbers were drawn — for it the
 * factor is exactly 1, so its drawing is unchanged to the last bit.
 */
export const MASCOT_EYE_REFERENCE_RADIUS = 24;

/** The character's frame in its own units (room for every pose included, e.g. a wave). */
export interface MascotView {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** The two limb bones of the skeleton — the ONE declaration of their names (rig field · paint order). */
export type MascotLimb = 'limbLeft' | 'limbRight';

export interface MascotRig {
  readonly view: MascotView;
  /** Ground under the character — never moves. */
  readonly base: readonly MascotShape[];
  /** Body — breathes about its pivot (where it stands). */
  readonly body: MascotBone;
  /** The limb on the viewer's left. */
  readonly limbLeft: MascotBone;
  /** The limb on the viewer's right — the one that waves hello. */
  readonly limbRight: MascotBone;
  /**
   * Limbs painted BEHIND the body (draw order is data of the skeleton — Spine/Rive), left before right.
   * Absent ⇒ today's order: body, then both limbs in front.
   */
  readonly limbsBehindBody?: readonly MascotLimb[];
  readonly head: {
    readonly pivot: MascotPoint;
    /** Everything under the eyes (head shape, eye sockets). */
    readonly under: readonly MascotShape[];
    readonly eyes: readonly [MascotEye, MascotEye];
    readonly upperMouth: readonly MascotShape[];
    /** Opens by squashing about its pivot (the top edge). */
    readonly lowerMouth: MascotBone;
    /** Everything over the eyes (brows, glasses, a helmet brim), so a blink happens BEHIND them. */
    readonly over: readonly MascotShape[];
  };
}
