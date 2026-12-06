/**
 * ADR-956 Ε5 · Δ25 (2026-12-06) — the FLAT owl of Nestor as data: the shapes of the approved sketch (artifact
 * «Κουκουβάγια του Νέστωρ, ανοιχτά φόντα»), grouped by BONE so the pose (`owl-pose.ts`) can turn, lift and squash
 * each part without touching the drawing.
 *
 * 🔑 Pure data, no canvas: the painter (`paint-mascot-layer.ts`) is the ONE reader. Coordinates are the sketch's own
 * units; `OWL_VIEW` is the owl's bounding frame inside them, which the painter fits into the layer box.
 * 🔑 Colour is a ROLE, never a value: `primary` / `secondary` come from the layer's palette (ADR-956 Δ16 · Δ42β),
 * so the same rig wears any company's colours. Glasses, beak, feet and olive branch keep their own colours.
 *
 * @module lib/media/video-composer/mascot/owl-rig
 */

/** Where a shape takes its colour from: the layer palette (two roles + a shade of the first) or a fixed colour. */
export type OwlInk = 'primary' | 'secondary' | 'primary-shade' | { readonly fixed: string };

export type OwlGeometry =
  | { readonly kind: 'path'; readonly d: string }
  | { readonly kind: 'ellipse'; readonly cx: number; readonly cy: number; readonly rx: number; readonly ry: number; readonly turnDeg?: number };

export interface OwlStroke {
  readonly ink: OwlInk;
  readonly width: number;
  readonly round?: boolean;
}

export interface OwlShape {
  readonly geometry: OwlGeometry;
  readonly fill?: OwlInk;
  readonly stroke?: OwlStroke;
  /** 0…1; absent ⇒ 1. */
  readonly opacity?: number;
}

export interface OwlPoint {
  readonly x: number;
  readonly y: number;
}

/** A part that moves as one, about its pivot. */
export interface OwlBone {
  readonly pivot: OwlPoint;
  readonly shapes: readonly OwlShape[];
}

/** One eye: white disc, pupil and highlight are drawn from these numbers so the gaze can move the pupil alone. */
export interface OwlEye {
  readonly centre: OwlPoint;
  readonly radius: number;
}

export interface OwlRig {
  /** Plinth with the meander — never moves. */
  readonly base: readonly OwlShape[];
  /** Body, chest pattern and feet — breathes about its pivot (the feet on the plinth). */
  readonly body: OwlBone;
  readonly wingLeft: OwlBone;
  /** The right wing (viewer's right) carries the olive branch and waves. */
  readonly wingRight: OwlBone;
  readonly head: {
    readonly pivot: OwlPoint;
    /** Ears, head, eye discs — under the eyes. */
    readonly under: readonly OwlShape[];
    readonly eyes: readonly [OwlEye, OwlEye];
    readonly upperBeak: readonly OwlShape[];
    /** Opens by squashing about its pivot (the top edge). */
    readonly lowerBeak: OwlBone;
    /** Brows and glasses — over the eyes, so a blink happens BEHIND the lenses. */
    readonly over: readonly OwlShape[];
  };
}

/** The owl's frame in rig units (with room for the wave and the branch). */
export const OWL_VIEW = { x: 88, y: 170, w: 236, h: 374 } as const;

/** The sketch's colours — Giorgio's decision 2026-12-06 (ADR-956 Ε5); they change if Nestor gets official colours. */
export const NESTOR_MASCOT_PALETTE = { primary: '#1f4fbf', secondary: '#f2b632' } as const;

const BEAK = { fixed: '#e0a23a' } as const;
const BEAK_LOWER = { fixed: '#b87618' } as const;
const GLASSES = { fixed: '#2a2f3a' } as const;
const BROW = { fixed: '#f4f4f4' } as const;
const OLIVE_STEM = { fixed: '#5c7a2e' } as const;
const OLIVE_LEAF = { fixed: '#7a9a3c' } as const;
const OLIVE_FRUIT = { fixed: '#3d4a22' } as const;

const path = (d: string): OwlGeometry => ({ kind: 'path', d });
const circle = (cx: number, cy: number, r: number): OwlGeometry => ({ kind: 'ellipse', cx, cy, rx: r, ry: r });

const MEANDER =
  'M104 532 v-14 h12 v8 h-6 M124 532 v-14 h12 v8 h-6 M144 532 v-14 h12 v8 h-6 M164 532 v-14 h12 v8 h-6 '
  + 'M184 532 v-14 h12 v8 h-6 M204 532 v-14 h12 v8 h-6 M224 532 v-14 h12 v8 h-6 M244 532 v-14 h12 v8 h-6';
const CHEST =
  'M140 380 l10 10 l10 -10 M170 380 l10 10 l10 -10 M200 380 l10 10 l10 -10 M150 410 l10 10 l10 -10 '
  + 'M180 410 l10 10 l10 -10 M160 440 l10 10 l10 -10 M190 440 l10 10 l10 -10 M170 470 l10 10 l10 -10';

export const NESTOR_OWL_RIG: OwlRig = {
  base: [
    { geometry: path('M100 512 h160 a4 4 0 0 1 4 4 v18 a4 4 0 0 1 -4 4 h-160 a4 4 0 0 1 -4 -4 v-18 a4 4 0 0 1 4 -4 z'), fill: 'secondary' },
    { geometry: path(MEANDER), stroke: { ink: 'primary', width: 3 } },
  ],
  body: {
    pivot: { x: 180, y: 514 },
    shapes: [
      { geometry: { kind: 'ellipse', cx: 180, cy: 420, rx: 74, ry: 96 }, fill: 'primary' },
      { geometry: path(CHEST), stroke: { ink: 'secondary', width: 3 }, opacity: 0.75 },
      { geometry: path('M156 506 v8 M166 506 v8 M194 506 v8 M204 506 v8'), stroke: { ink: BEAK, width: 5, round: true } },
    ],
  },
  wingLeft: {
    pivot: { x: 138, y: 360 },
    shapes: [{ geometry: path('M120 360 q-34 50 -14 120 q20 -14 32 -66 z'), fill: 'primary-shade' }],
  },
  wingRight: {
    pivot: { x: 222, y: 360 },
    shapes: [
      { geometry: path('M240 360 q34 50 14 120 q-20 -14 -32 -66 z'), fill: 'primary-shade' },
      { geometry: path('M262 470 q30 -30 50 -80'), stroke: { ink: OLIVE_STEM, width: 4 } },
      { geometry: { kind: 'ellipse', cx: 290, cy: 440, rx: 12, ry: 5, turnDeg: -50 }, fill: OLIVE_LEAF },
      { geometry: { kind: 'ellipse', cx: 302, cy: 414, rx: 12, ry: 5, turnDeg: -70 }, fill: OLIVE_LEAF },
      { geometry: { kind: 'ellipse', cx: 282, cy: 454, rx: 12, ry: 5, turnDeg: 20 }, fill: OLIVE_LEAF },
      { geometry: circle(298, 430, 5), fill: OLIVE_FRUIT },
    ],
  },
  head: {
    pivot: { x: 180, y: 336 },
    under: [
      { geometry: path('M110 230 l14 -46 l30 34 z'), fill: 'primary' },
      { geometry: path('M250 230 l-14 -46 l-30 34 z'), fill: 'primary' },
      { geometry: { kind: 'ellipse', cx: 180, cy: 262, rx: 86, ry: 74 }, fill: 'primary' },
      { geometry: circle(146, 262, 34), fill: 'secondary' },
      { geometry: circle(214, 262, 34), fill: 'secondary' },
    ],
    eyes: [{ centre: { x: 146, y: 262 }, radius: 24 }, { centre: { x: 214, y: 262 }, radius: 24 }],
    upperBeak: [{ geometry: path('M168 290 h24 l-12 18 z'), fill: BEAK }],
    lowerBeak: { pivot: { x: 180, y: 300 }, shapes: [{ geometry: path('M171 300 h18 l-9 10 z'), fill: BEAK_LOWER }] },
    over: [
      { geometry: path('M112 222 q34 -22 62 6 M248 222 q-34 -22 -62 6'), stroke: { ink: BROW, width: 9, round: true } },
      { geometry: circle(146, 262, 30), stroke: { ink: GLASSES, width: 5 } },
      { geometry: circle(214, 262, 30), stroke: { ink: GLASSES, width: 5 } },
      { geometry: path('M176 258 q4 -5 8 0'), stroke: { ink: GLASSES, width: 5 } },
    ],
  },
};
