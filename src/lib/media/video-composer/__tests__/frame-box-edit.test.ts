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
} from '../frame-box-edit';
import { LAYER_EDIT_LIMITS } from '../layer-edits';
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

describe('nudge', () => {
  const tl = timeline([chapter('c', [scene('s', 2)])]);

  it('one OUTPUT pixel per press, ten with Shift', () => {
    expect(nudgeBox(BOX, { x: 1, y: 0 }, tl).x).toBeCloseTo(0.2 + 1 / 1080, 12);
    expect(nudgeBox(BOX, { x: 0, y: -1 }, tl, true).y).toBeCloseTo(0.2 - 10 / 1920, 12);
  });
});
