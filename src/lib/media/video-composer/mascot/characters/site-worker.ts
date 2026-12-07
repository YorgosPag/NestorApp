/**
 * ADR-956 Δ42(β) · 2α (2026-12-07) — the site worker, the first CLIENT character, as data on the shared skeleton
 * (`../mascot-rig`): the shapes of the approved sketch (`HANDOFFS/2026-12-07_ADR-956_E1-variants_sketch.html`,
 * decisions Ε-1α = Β rounded corners · Ε-1β = β fewer shapes · Ε-1γ = pill shadow · Ε-1δ = δ1 no hair), grouped by bone.
 * 23 shapes: 21 here + the 2 eyes the shared painter draws.
 *
 * 🔑 Colour roles: overall `primary`, trousers and sleeves `primary-shade`, helmet and brim `secondary` — so the worker
 * wears the company's colours. Skin, boots, gloves and the reflective stripe keep their own colours.
 * 🔑 ONE skin tone for now (Ε-2: a choice of tones comes later, as its own field).
 * 🔑 Drawn in the SAME units as the owl (`view` ≈ 236 × 384): the shared pose moves both in rig units, and the eye scales
 * its own offsets (`MASCOT_EYE_REFERENCE_RADIUS`).
 *
 * @module lib/media/video-composer/mascot/characters/site-worker
 */

import { mascotCircle, mascotPath, type MascotRig } from '../mascot-rig';

const SKIN = { fixed: '#f1c49c' } as const;
const SKIN_SHADE = { fixed: '#e8b48a' } as const;
const CHEEK = { fixed: '#e88a7a' } as const;
const NOSE = { fixed: '#e3a57f' } as const;
const MOUTH = { fixed: '#7a2e2e' } as const;
const BROW = { fixed: '#5a3a24' } as const;
const BOOTS = { fixed: '#3b2f2a' } as const;
const GLOVE = { fixed: '#d98e2b' } as const;
const REFLECTIVE_STRIPE = { fixed: '#dfe3e8' } as const;
const SHADOW = { fixed: '#000000' } as const;

const TROUSERS = 'M142 428 h76 l1.8 72 q0.2 8 -4 8 h-28.2 l-4 -46 q-1 -6 -6 -6 q-5 0 -6 6 l-4 46 h-23.6 q-4 0 -3.8 -8 z';
const BOOT_PAIR = 'M134 504 h40 a6 6 0 0 1 6 6 v6 h-50 v-4 a8 8 0 0 1 4 -8 z M186 504 h40 a6 6 0 0 1 4 8 v4 h-50 v-6 a6 6 0 0 1 6 -6 z';
const OVERALL = 'M134 344 q46 -14 92 0 l9 86 q1 10 -9 10 h-92 q-10 0 -9 -10 z';
const STRIPE = 'M134 400 h92 a6 6 0 0 1 0 12 h-92 a6 6 0 0 1 0 -12 z';
const HELMET = 'M120 244 q0 -74 60 -78 q60 4 60 78 z';
const BRIM = 'M108 236 h144 a6 6 0 0 1 0 12 h-144 a6 6 0 0 1 0 -12 z';

export const SITE_WORKER_RIG: MascotRig = {
  /** The sketch's frame, with room for the wave. */
  view: { x: 88, y: 160, w: 236, h: 384 },
  /** A flat pill shadow (Ε-1γ). */
  base: [{ geometry: mascotPath('M110 514 h140 a8 8 0 0 1 0 16 h-140 a8 8 0 0 1 0 -16 z'), fill: SHADOW, opacity: 0.16 }],
  /** Trousers, boots, overall, reflective stripe, collar; pivot = the soles. */
  body: {
    pivot: { x: 180, y: 516 },
    shapes: [
      { geometry: mascotPath(TROUSERS), fill: 'primary-shade' },
      { geometry: mascotPath(BOOT_PAIR), fill: BOOTS },
      { geometry: mascotPath(OVERALL), fill: 'primary' },
      { geometry: mascotPath(STRIPE), fill: REFLECTIVE_STRIPE },
      { geometry: mascotPath('M164 346 l16 18 l16 -18'), stroke: { ink: SKIN_SHADE, width: 8, round: true, join: 'round' } },
    ],
  },
  /** The left arm hangs BEHIND the overall (the sketch's draw order); the right one, which waves, stays in front. */
  limbsBehindBody: ['limbLeft'],
  /** Sleeve and glove; pivot = the shoulder, mirror of the right one. */
  limbLeft: {
    pivot: { x: 138, y: 352 },
    shapes: [
      { geometry: mascotPath('M140 352 q-34 34 -28 98 h22 q-2 -52 18 -86 z'), fill: 'primary-shade' },
      { geometry: mascotCircle(123, 458, 13), fill: GLOVE },
    ],
  },
  /** The arm that waves; pivot = the shoulder the sketch's wave turns about. */
  limbRight: {
    pivot: { x: 222, y: 352 },
    shapes: [
      { geometry: mascotPath('M220 352 q34 34 28 98 h-22 q2 -52 -18 -86 z'), fill: 'primary-shade' },
      { geometry: mascotCircle(237, 458, 13), fill: GLOVE },
    ],
  },
  head: {
    /** The neck, between the chin (y 338) and the collar (y 346). */
    pivot: { x: 180, y: 340 },
    /** Ears, face, cheeks. */
    under: [
      { geometry: { kind: 'ellipse', cx: 122, cy: 282, rx: 10, ry: 14 }, fill: SKIN_SHADE },
      { geometry: { kind: 'ellipse', cx: 238, cy: 282, rx: 10, ry: 14 }, fill: SKIN_SHADE },
      { geometry: { kind: 'ellipse', cx: 180, cy: 278, rx: 58, ry: 60 }, fill: SKIN },
      { geometry: { kind: 'ellipse', cx: 146, cy: 300, rx: 10, ry: 6 }, fill: CHEEK, opacity: 0.45 },
      { geometry: { kind: 'ellipse', cx: 214, cy: 300, rx: 10, ry: 6 }, fill: CHEEK, opacity: 0.45 },
    ],
    eyes: [{ centre: { x: 158, y: 272 }, radius: 15 }, { centre: { x: 202, y: 272 }, radius: 15 }],
    /** The nose. */
    upperMouth: [{ geometry: { kind: 'ellipse', cx: 180, cy: 296, rx: 7, ry: 5 }, fill: NOSE }],
    /** Opens about its top edge. */
    lowerMouth: { pivot: { x: 180, y: 312 }, shapes: [{ geometry: mascotPath('M167 312 q13 12 26 0 z'), fill: MOUTH }] },
    /** Brows, helmet, its seam and brim — over the eyes, so a blink happens under the helmet. */
    over: [
      { geometry: mascotPath('M150 254 q10 -6 20 0 M190 254 q10 -6 20 0'), stroke: { ink: BROW, width: 5, round: true } },
      { geometry: mascotPath(HELMET), fill: 'secondary' },
      { geometry: mascotPath('M180 170 v72'), stroke: { ink: SHADOW, width: 10 }, opacity: 0.16 },
      { geometry: mascotPath(BRIM), fill: 'secondary' },
    ],
  },
};
