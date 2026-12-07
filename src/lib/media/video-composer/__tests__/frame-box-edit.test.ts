/**
 * ADR-957 §3.26 — editing a layer box on the frame: hit test at an instant, the eight handles, Alt, snapping, nudge.
 */

import {
  BOX_HANDLES,
  boxContains,
  handlePoint,
  hitTestLayer,
  nudgeBox,
  resizeBox,
  snapLinesAt,
  snapMovedBox,
  snapResizedBox,
  toLocalDelta,
  turnedBoxBounds,
} from '../frame-box-edit';
import { LAYER_EDIT_LIMITS } from '../layer-edits';
import { toFrameDelta } from '../rotated-box';
import type { TimelineBox, TimelineLayer } from '../timeline-types';
import { chapter, scene, timeline } from './timeline-fixtures';

const rect = (id: string, box: TimelineBox, over: Partial<TimelineLayer> = {}): TimelineLayer =>
  ({ id, kind: 'rect', fill: '#000', box, ...over }) as TimelineLayer;

const BOX: TimelineBox = { x: 0.2, y: 0.2, w: 0.4, h: 0.2 };
const SQUARE = { aspect: 1 };

describe('hit test', () => {
  const below = rect('below', { x: 0, y: 0, w: 1, h: 1 });
  const above = rect('above', BOX);
  const late = rect('late', BOX, { startSec: 1 });
  const tl = timeline([chapter('c', [scene('s', 2, [below, above, late])])]);

  it('the TOP-most layer on screen at the instant wins', () => {
    expect(hitTestLayer(tl, 0.5, { x: 0.3, y: 0.3 })?.layer.id).toBe('above');
    expect(hitTestLayer(tl, 1.5, { x: 0.3, y: 0.3 })?.layer.id).toBe('late');
    expect(hitTestLayer(tl, 0.5, { x: 0.9, y: 0.9 })?.layer.id).toBe('below');
  });

  it('nothing under the pointer ⇒ null', () => {
    const empty = timeline([chapter('c', [scene('s', 2, [above])])]);
    expect(hitTestLayer(empty, 0.5, { x: 0.9, y: 0.9 })).toBeNull();
  });
});

describe('local axes (rotation-ready)', () => {
  it('rotation 0 ⇒ the motion unchanged; a quarter turn swaps the axes', () => {
    const d = { x: 0.1, y: 0 };
    expect(toLocalDelta(d, 0, 0.5625)).toBe(d);
    const turned = toLocalDelta(d, Math.PI / 2, 1);
    expect(turned.x).toBeCloseTo(0, 12);
    expect(turned.y).toBeCloseTo(-0.1, 12);
  });

  it('containment of a rotated box', () => {
    const thin: TimelineBox = { x: 0.4, y: 0.45, w: 0.2, h: 0.1 };
    expect(boxContains(thin, { x: 0.58, y: 0.5 })).toBe(true);
    expect(boxContains(thin, { x: 0.58, y: 0.5 }, Math.PI / 2)).toBe(false);
  });
});

describe('handles', () => {
  it('eight handles, each on its edge or corner', () => {
    expect(BOX_HANDLES).toHaveLength(8);
    expect(handlePoint(BOX, 'nw')).toEqual({ x: 0.2, y: 0.2 });
    const east = handlePoint(BOX, 'e');
    expect(east.x).toBeCloseTo(0.6, 12);
    expect(east.y).toBeCloseTo(0.3, 12);
  });

  it('a side handle changes ONE dimension and keeps the opposite edge', () => {
    const { box, scale } = resizeBox(BOX, 'e', { x: 0.1, y: 0.3 }, SQUARE);
    expect(scale).toBe(1);
    expect(box.x).toBe(0.2);
    expect(box.w).toBeCloseTo(0.5, 12);
    expect(box.h).toBe(0.2);
    const west = resizeBox(BOX, 'w', { x: 0.1, y: 0 }, SQUARE).box;
    expect(west.x + west.w).toBeCloseTo(0.6, 12);
    expect(west.w).toBeCloseTo(0.3, 12);
  });

  it('Alt resizes about the centre: both edges move', () => {
    const { box } = resizeBox(BOX, 'e', { x: 0.1, y: 0 }, { ...SQUARE, alt: true });
    expect(box.w).toBeCloseTo(0.6, 12);
    expect(box.x + box.w / 2).toBeCloseTo(0.4, 12);
  });

  it('a corner keeps the proportion, keeps the opposite corner, and returns the scale for the font size', () => {
    const { box, scale } = resizeBox(BOX, 'se', { x: 0.4, y: 0.2 }, SQUARE);
    expect(scale).toBeCloseTo(2, 12);
    expect(box).toMatchObject({ x: 0.2, y: 0.2 });
    expect(box.w / box.h).toBeCloseTo(2, 12);
  });

  it('no handle shrinks a side below the limit', () => {
    const side = resizeBox(BOX, 'e', { x: -5, y: 0 }, SQUARE).box;
    expect(side.w).toBe(LAYER_EDIT_LIMITS.minBoxSide);
    const corner = resizeBox(BOX, 'se', { x: -5, y: -5 }, SQUARE).box;
    expect(Math.min(corner.w, corner.h)).toBeCloseTo(LAYER_EDIT_LIMITS.minBoxSide, 12);
  });
});

describe('resizing a ROTATED box keeps its anchor fixed ON SCREEN (Φ3 — ADR-957 §3.30)', () => {
  // A 16:9 output in pixels; the box turns about its centre in this square (pixel) space, clockwise for θ > 0
  // (y down — the direction of `ctx.rotate` and CSS `rotate()`). Written out here on purpose, NOT through
  // `rotated-box`: the anchor is judged by an independent hand.
  const W = 1920;
  const H = 1080;
  const ROTATED = { aspect: W / H, rotation: Math.PI / 6 };

  /** Where the point at (`sx`, `sy`) ∈ {−1, 0, 1}² of the box (−1 = near edge) lands on screen, in pixels. */
  function onScreen(box: TimelineBox, rotation: number, sx: number, sy: number): { x: number; y: number } {
    const cx = (box.x + box.w / 2) * W;
    const cy = (box.y + box.h / 2) * H;
    const ox = (sx * box.w * W) / 2;
    const oy = (sy * box.h * H) / 2;
    const cos = Math.cos(rotation);
    const sin = Math.sin(rotation);
    return { x: cx + ox * cos - oy * sin, y: cy + ox * sin + oy * cos };
  }

  function expectSamePixel(a: { x: number; y: number }, b: { x: number; y: number }): void {
    expect(a.x).toBeCloseTo(b.x, 6);
    expect(a.y).toBeCloseTo(b.y, 6);
  }

  it('a corner: the OPPOSITE corner stays where it was on screen', () => {
    const { box, scale } = resizeBox(BOX, 'se', { x: 0.05, y: 0.04 }, ROTATED);
    expect(scale).not.toBeCloseTo(1, 3);
    expectSamePixel(onScreen(box, ROTATED.rotation, -1, -1), onScreen(BOX, ROTATED.rotation, -1, -1));
  });

  it('a side: the middle of the OPPOSITE side stays where it was on screen', () => {
    const east = resizeBox(BOX, 'e', { x: 0.06, y: 0.02 }, ROTATED).box;
    expect(east.w).not.toBeCloseTo(BOX.w, 3);
    expectSamePixel(onScreen(east, ROTATED.rotation, -1, 0), onScreen(BOX, ROTATED.rotation, -1, 0));
    const north = resizeBox(BOX, 'n', { x: 0.01, y: -0.05 }, ROTATED).box;
    expect(north.h).not.toBeCloseTo(BOX.h, 3);
    expectSamePixel(onScreen(north, ROTATED.rotation, 0, 1), onScreen(BOX, ROTATED.rotation, 0, 1));
  });

  it('Alt: the centre stays where it was', () => {
    const { box } = resizeBox(BOX, 'sw', { x: -0.05, y: 0.03 }, { ...ROTATED, alt: true });
    expectSamePixel(onScreen(box, ROTATED.rotation, 0, 0), onScreen(BOX, ROTATED.rotation, 0, 0));
  });

  it('a quarter turn the other way, on a 9:16 frame, holds too', () => {
    const tall = { aspect: H / W, rotation: -Math.PI / 2 };
    const { box } = resizeBox(BOX, 'nw', { x: -0.03, y: 0.02 }, tall);
    const at = (b: TimelineBox) => {
      // Same judge with the axes of a 1080 × 1920 frame.
      const cx = (b.x + b.w / 2) * H;
      const cy = (b.y + b.h / 2) * W;
      const ox = (b.w * H) / 2;
      const oy = (b.h * W) / 2;
      return { x: cx + ox * Math.cos(tall.rotation) - oy * Math.sin(tall.rotation), y: cy + ox * Math.sin(tall.rotation) + oy * Math.cos(tall.rotation) };
    };
    expectSamePixel(at(box), at(BOX));
  });
});

describe('snapping', () => {
  const lines = { x: [0, 0.5, 1], y: [0, 0.5, 1] };

  it('a moved box snaps its nearest edge or centre, per axis, and says where the guide is', () => {
    const moved: TimelineBox = { x: 0.305, y: 0.71, w: 0.4, h: 0.2 };
    const { box, guides } = snapMovedBox(moved, lines, 0.01);
    expect(box.x).toBeCloseTo(0.3, 12); // its centre lands on 0.5
    expect(box.y).toBeCloseTo(0.71, 12); // nothing within reach on y
    expect(guides).toEqual([{ axis: 'x', at: 0.5 }]);
  });

  it('a side resize snaps only the dragged edge', () => {
    const resized = resizeBox(BOX, 'e', { x: 0.395, y: 0 }, SQUARE);
    const { box, guides } = snapResizedBox(resized, BOX, 'e', lines, 0.01);
    expect(box.x + box.w).toBeCloseTo(1, 12);
    expect(box.x).toBe(0.2);
    expect(guides).toEqual([{ axis: 'x', at: 1 }]);
  });

  it('a corner snap keeps the proportion: the closer axis decides the scale', () => {
    const resized = resizeBox(BOX, 'se', { x: 0.195, y: 0.0975 }, SQUARE);
    const { box, scale } = snapResizedBox(resized, BOX, 'se', lines, 0.01);
    expect(box.x + box.w).toBeCloseTo(0.8, 12);
    expect(box.y + box.h).toBeCloseTo(0.5, 12);
    expect(scale).toBeCloseTo(1.5, 12);
  });

  it('snap lines: frame, the applicable platform UI areas and the OTHER layers on screen — never the edited one', () => {
    const tl = timeline([chapter('c', [scene('s', 2, [rect('me', BOX), rect('other', { x: 0.7, y: 0.1, w: 0.1, h: 0.1 })])])]);
    const got = snapLinesAt({ timeline: tl, timeSec: 0.5, platforms: [], exclude: { sceneId: 's', layerId: 'me' } });
    for (const at of [0, 0.5, 1, 0.7, 0.75, 0.8]) {
      expect(got.x.some((x) => Math.abs(x - at) < 1e-12)).toBe(true);
    }
    expect(got.x).not.toContain(0.2);
    const withZones = snapLinesAt({ timeline: tl, timeSec: 0.5, platforms: ['instagram-reels'], exclude: { sceneId: 's', layerId: 'me' } });
    expect(withZones.y.length).toBeGreaterThan(got.y.length);
  });
});

describe('snapping a TURNED box with its turned bounds (ADR-957 §3.30 Π5 — Figma)', () => {
  const TURN = { rotation: Math.PI / 6, aspect: 16 / 9 };

  /** Where the point at (`sx`, `sy`) ∈ {−1, 0, 1}² of a box turned by TURN lands, in frame fractions. */
  const pointOf = (box: TimelineBox, sx: number, sy: number) => {
    const d = toFrameDelta({ x: (sx * box.w) / 2, y: (sy * box.h) / 2 }, TURN.rotation, TURN.aspect);
    return { x: box.x + box.w / 2 + d.x, y: box.y + box.h / 2 + d.y };
  };

  it('angle 0 ⇒ the unturned path, the same bits (characterisation)', () => {
    const lines = { x: [0, 0.5, 1], y: [0, 0.5, 1] };
    const flat = { rotation: 0, aspect: 16 / 9 };
    const moved: TimelineBox = { x: 0.305, y: 0.71, w: 0.4, h: 0.2 };
    expect(snapMovedBox(moved, lines, 0.01, flat)).toEqual(snapMovedBox(moved, lines, 0.01));
    const corner = resizeBox(BOX, 'se', { x: 0.195, y: 0.0975 }, SQUARE);
    expect(snapResizedBox(corner, BOX, 'se', lines, 0.01, false, flat)).toEqual(snapResizedBox(corner, BOX, 'se', lines, 0.01));
    expect(turnedBoxBounds(BOX, flat)).toBe(BOX);
  });

  it('a turned MOVE puts an edge of its turned bounds on the line; the box keeps its shape', () => {
    const bounds = turnedBoxBounds(BOX, TURN);
    const line = bounds.x - 0.004;
    const { box, guides } = snapMovedBox(BOX, { x: [line], y: [] }, 0.01, TURN);
    expect(turnedBoxBounds(box, TURN).x).toBeCloseTo(line, 12);
    expect([box.w, box.h, box.y]).toEqual([BOX.w, BOX.h, BOX.y]);
    expect(guides).toEqual([{ axis: 'x', at: line }]);
  });

  it('a turned CORNER resize puts the bounds edge on the line, the opposite corner fixed, the proportion kept', () => {
    const resized = resizeBox(BOX, 'se', { x: 0.03, y: 0.04 }, TURN);
    const right = turnedBoxBounds(resized.box, TURN);
    const line = right.x + right.w + 0.003;
    const snapped = snapResizedBox(resized, BOX, 'se', { x: [line], y: [] }, 0.01, false, TURN);
    const bounds = turnedBoxBounds(snapped.box, TURN);
    expect(bounds.x + bounds.w).toBeCloseTo(line, 12);
    expect(snapped.guides).toEqual([{ axis: 'x', at: line }]);
    expect(snapped.box.w / BOX.w).toBeCloseTo(snapped.scale, 12);
    expect(snapped.box.h / BOX.h).toBeCloseTo(snapped.scale, 12);
    const anchor = pointOf(snapped.box, -1, -1);
    expect(anchor.x).toBeCloseTo(pointOf(BOX, -1, -1).x, 12);
    expect(anchor.y).toBeCloseTo(pointOf(BOX, -1, -1).y, 12);
  });

  it('a turned SIDE resize puts the bounds edge on the line, the middle of the opposite side fixed', () => {
    const resized = resizeBox(BOX, 'e', { x: 0.04, y: 0.01 }, TURN);
    const right = turnedBoxBounds(resized.box, TURN);
    const line = right.x + right.w - 0.003;
    const snapped = snapResizedBox(resized, BOX, 'e', { x: [line], y: [] }, 0.01, false, TURN);
    const bounds = turnedBoxBounds(snapped.box, TURN);
    expect(bounds.x + bounds.w).toBeCloseTo(line, 12);
    expect(snapped.box.h).toBe(BOX.h);
    expect(snapped.scale).toBe(1);
    const anchor = pointOf(snapped.box, -1, 0);
    expect(anchor.x).toBeCloseTo(pointOf(BOX, -1, 0).x, 12);
    expect(anchor.y).toBeCloseTo(pointOf(BOX, -1, 0).y, 12);
  });
});

describe('nudge', () => {
  const tl = timeline([chapter('c', [scene('s', 2)])]);

  it('one OUTPUT pixel per press, ten with Shift', () => {
    expect(nudgeBox(BOX, { x: 1, y: 0 }, tl).x).toBeCloseTo(0.2 + 1 / 1080, 12);
    expect(nudgeBox(BOX, { x: 0, y: -1 }, tl, true).y).toBeCloseTo(0.2 - 10 / 1920, 12);
  });
});

/**
 * 🧭 Golden of the 8 signs (CompassHandle SSoT Φ5 · ADR-957 §3.30): the literal table lives HERE, not in the code — so a
 * wrong source of signs turns red. x right, y down; 0 = the handle does not grab that axis.
 */
const GOLDEN_BOX_SIGN = {
  n: { x: 0, y: -1 }, ne: { x: 1, y: -1 }, e: { x: 1, y: 0 }, se: { x: 1, y: 1 },
  s: { x: 0, y: 1 }, sw: { x: -1, y: 1 }, w: { x: -1, y: 0 }, nw: { x: -1, y: -1 },
} as const;
type GoldenHandle = keyof typeof GOLDEN_BOX_SIGN;
const GOLDEN = Object.entries(GOLDEN_BOX_SIGN) as [GoldenHandle, (typeof GOLDEN_BOX_SIGN)[GoldenHandle]][];

describe('🧭 Γ1 — the 8 handles: each grabs ITS OWN side', () => {
  // BOX: x 0.2…0.6, y 0.2…0.4. The anchor on an axis with sign s sits at start + length·(1 − s)/2: the opposite edge for
  // s = ±1, the centre for s = 0.
  const GROW = 0.05;
  const anchorX = (box: TimelineBox, s: number) => box.x + (box.w * (1 - s)) / 2;
  const anchorY = (box: TimelineBox, s: number) => box.y + (box.h * (1 - s)) / 2;

  it('the order array holds EXACTLY the 8 compass handles', () => {
    expect(BOX_HANDLES).toHaveLength(8);
    expect([...BOX_HANDLES].sort()).toEqual(Object.keys(GOLDEN_BOX_SIGN).sort());
  });

  it.each(GOLDEN)('%s — handlePoint sits on its edge/corner', (handle, sign) => {
    const at = handlePoint(BOX, handle);
    expect(at.x).toBeCloseTo(0.2 + (0.4 * (sign.x + 1)) / 2, 12);
    expect(at.y).toBeCloseTo(0.2 + (0.2 * (sign.y + 1)) / 2, 12);
  });

  it.each(GOLDEN)('%s — dragged outward: side = one axis (scale 1), corner = proportional; the anchor stays', (handle, sign) => {
    const { box, scale } = resizeBox(BOX, handle, { x: sign.x * GROW, y: sign.y * GROW }, SQUARE);
    if (sign.x !== 0 && sign.y !== 0) {
      expect(scale).toBeGreaterThan(1);
      expect(box.w).toBeCloseTo(0.4 * scale, 12);
      expect(box.h).toBeCloseTo(0.2 * scale, 12);
    } else {
      expect(scale).toBe(1);
      expect(box.w).toBeCloseTo(0.4 + Math.abs(sign.x) * GROW, 12);
      expect(box.h).toBeCloseTo(0.2 + Math.abs(sign.y) * GROW, 12);
    }
    expect(anchorX(box, sign.x)).toBeCloseTo(anchorX(BOX, sign.x), 12);
    expect(anchorY(box, sign.y)).toBeCloseTo(anchorY(BOX, sign.y), 12);
  });
});
