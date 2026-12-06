/**
 * ADR-957 §3.27 — one gesture on a layer of the frame: pointer → frame point, move (snap · Shift), corner (font size
 * follows), the way back from what is seen to the layer's own box, nudge, Tab order.
 */

import {
  cycleLayerOnScreen,
  framePointAt,
  gestureFrameAt,
  nudgeLayerEdit,
  toBaseBox,
  turnLayerEdit,
  type GestureContext,
} from '../frame-edit-session';
import { degToRad } from '@/lib/geometry/angle';
import type { LayerOnScreen } from '../layers-on-screen';
import { toFrameDelta, turnedBoxCorners } from '../rotated-box';
import type { TimelineBox, TimelineLayer, TimelineTextLayer } from '../timeline-types';
import { chapter, scene, timeline } from './timeline-fixtures';

const BOX: TimelineBox = { x: 0.2, y: 0.2, w: 0.4, h: 0.2 };

const text = (box: TimelineBox): TimelineTextLayer =>
  ({ id: 't', kind: 'text', text: 'Γεια', box, fontSize: 0.05, fontWeight: 400, color: '#fff', align: 'start', verticalAlign: 'top' }) as TimelineTextLayer;

const on = (layer: TimelineLayer, box: TimelineBox = layer.box): LayerOnScreen =>
  ({ layer, box, rotation: 0, outline: turnedBoxCorners(box, 0, 1), sceneId: 's', chapterIndex: 0, sceneIndex: 0 });

const CTX: GestureContext = { lines: null, threshold: 0.01, aspect: 1, shift: false, alt: false };

describe('framePointAt', () => {
  it('pixels → fractions of the box; outside the frame is NOT clamped (a drag may leave it)', () => {
    const rect = { left: 100, top: 50, width: 200, height: 400 };
    expect(framePointAt(rect, 200, 250)).toEqual({ x: 0.5, y: 0.5 });
    expect(framePointAt(rect, 50, 50)).toEqual({ x: -0.25, y: 0 });
    expect(framePointAt({ left: 0, top: 0, width: 0, height: 0 }, 10, 10)).toEqual({ x: 0, y: 0 });
  });
});

describe('toBaseBox — from what is seen to the layer’s own box', () => {
  it('no animation ⇒ the same box', () => {
    const target = on(text(BOX));
    expect(toBaseBox(target, { x: 0.3, y: 0.25, w: 0.4, h: 0.2 })).toEqual({ x: 0.3, y: 0.25, w: 0.4, h: 0.2 });
  });

  it('a layer seen at half size and offset (enter animation) maps back exactly', () => {
    const target = on(text(BOX), { x: 0.3, y: 0.25, w: 0.2, h: 0.1 });
    const moved = { x: 0.35, y: 0.25, w: 0.2, h: 0.1 };
    const base = toBaseBox(target, moved);
    expect(base.x).toBeCloseTo(0.3, 12);
    expect(base.y).toBeCloseTo(0.2, 12);
    expect(base.w).toBeCloseTo(0.4, 12);
    expect(base.h).toBeCloseTo(0.2, 12);
  });
});

describe('gestureFrameAt — move', () => {
  const target = on(text(BOX));

  it('moves by the pointer motion and proposes only the box', () => {
    const frame = gestureFrameAt({ kind: 'move', target, from: { x: 0.3, y: 0.3 } }, { x: 0.35, y: 0.32 }, CTX);
    expect(frame.screenBox.x).toBeCloseTo(0.25, 12);
    expect(frame.screenBox.y).toBeCloseTo(0.22, 12);
    expect(Object.keys(frame.edit)).toEqual(['box']);
  });

  it('snaps the left edge to a line within the threshold and reports the guide', () => {
    const lines = { x: [0.26], y: [] };
    const frame = gestureFrameAt({ kind: 'move', target, from: { x: 0.3, y: 0.3 } }, { x: 0.355, y: 0.3 }, { ...CTX, lines });
    expect(frame.screenBox.x).toBeCloseTo(0.26, 12);
    expect(frame.guides).toEqual([{ axis: 'x', at: 0.26 }]);
  });

  it('Shift locks the smaller axis — and a snap may not move the box along it', () => {
    const lines = { x: [], y: [0.205] };
    const frame = gestureFrameAt(
      { kind: 'move', target, from: { x: 0.3, y: 0.3 } }, { x: 0.4, y: 0.302 }, { ...CTX, lines, shift: true },
    );
    expect(frame.screenBox.y).toBe(BOX.y);
    expect(frame.screenBox.x).toBeCloseTo(0.3, 12);
    expect(frame.guides).toEqual([]);
  });
});

describe('gestureFrameAt — resize', () => {
  it('a corner scales the box AND the font size of a text layer', () => {
    const target = on(text(BOX));
    const frame = gestureFrameAt(
      { kind: 'resize', target, from: { x: 0.6, y: 0.4 }, handle: 'se' }, { x: 0.8, y: 0.5 }, CTX,
    );
    const scale = frame.screenBox.w / BOX.w;
    expect(scale).toBeGreaterThan(1);
    expect(frame.screenBox.h / BOX.h).toBeCloseTo(scale, 12);
    expect(frame.edit.fontSize).toBeCloseTo(0.05 * scale, 12);
  });

  it('a side changes one dimension and leaves the font size alone', () => {
    const target = on(text(BOX));
    const frame = gestureFrameAt({ kind: 'resize', target, from: { x: 0.6, y: 0.3 }, handle: 'e' }, { x: 0.7, y: 0.3 }, CTX);
    expect(frame.screenBox.w).toBeCloseTo(0.5, 12);
    expect(frame.edit.fontSize).toBeUndefined();
  });

  it('a corner on a non-text layer proposes only the box', () => {
    const rect = { id: 'r', kind: 'rect', fill: '#000', box: BOX } as TimelineLayer;
    const frame = gestureFrameAt(
      { kind: 'resize', target: on(rect), from: { x: 0.6, y: 0.4 }, handle: 'se' }, { x: 0.8, y: 0.5 }, CTX,
    );
    expect(Object.keys(frame.edit)).toEqual(['box']);
  });
});

describe('gestureFrameAt — rotate (ADR-957 §3.30 Π6)', () => {
  // A rect turned 30° about its centre (0.4, 0.3); a pointer on a circle of radius 0.25 around it.
  const RECT = { id: 'r', kind: 'rect', fill: '#000', box: BOX, rotation: 30 } as TimelineLayer;
  const target: LayerOnScreen = { ...on(RECT), rotation: degToRad(30) };
  const centre = { x: 0.4, y: 0.3 };
  /** The point `deg` clockwise from straight above the centre (square frame). */
  const around = (deg: number) => ({ x: centre.x + 0.25 * Math.sin(degToRad(deg)), y: centre.y - 0.25 * Math.cos(degToRad(deg)) });
  const turn = (toDeg: number, ctx: Partial<GestureContext> = {}) =>
    gestureFrameAt({ kind: 'rotate', target, from: around(0) }, around(toDeg), { ...CTX, ...ctx });

  it('the angle is RELATIVE to the press: a press without motion keeps the stored angle (no jump)', () => {
    const frame = turn(0);
    expect(frame.turnDeg).toBeCloseTo(30, 9);
    expect(frame.edit).toEqual({ rotation: frame.turnDeg });
    expect(frame.rotation).toBeCloseTo(degToRad(30), 12);
    expect(frame.screenBox).toBe(BOX);
  });

  it('the stored angle + how far the pointer went round the centre', () => {
    expect(turn(37).turnDeg).toBeCloseTo(67, 9);
    expect(turn(-50).turnDeg).toBeCloseTo(-20, 9);
  });

  it('the magnet holds near a right angle (no key) — Ctrl/⌘ releases it', () => {
    expect(turn(58).turnDeg).toBe(90);
    expect(turn(58, { suspend: true }).turnDeg).toBeCloseTo(88, 9);
  });

  it('Shift ⇒ a multiple of 15°; Ctrl/⌘ with Shift ⇒ the raw angle', () => {
    expect(turn(37, { shift: true }).turnDeg).toBe(60);
    expect(turn(37, { shift: true, suspend: true }).turnDeg).toBeCloseTo(67, 9);
  });
});

describe('gestureFrameAt — resize of a TURNED layer goes along its own axes (ADR-957 §3.30, the fixed bug)', () => {
  it('a drag along the turned x axis widens the box by exactly that much', () => {
    const RECT = { id: 'r', kind: 'rect', fill: '#000', box: BOX, rotation: 30 } as TimelineLayer;
    const target: LayerOnScreen = { ...on(RECT), rotation: degToRad(30) };
    const along = toFrameDelta({ x: 0.05, y: 0 }, degToRad(30), 1);
    const from = { x: 0.6, y: 0.3 };
    const frame = gestureFrameAt({ kind: 'resize', target, from, handle: 'e' }, { x: from.x + along.x, y: from.y + along.y }, CTX);
    expect(frame.screenBox.w).toBeCloseTo(BOX.w + 0.05, 12);
    expect(frame.rotation).toBeCloseTo(degToRad(30), 12);
  });
});

describe('turnLayerEdit — the keyboard turn `[` / `]`', () => {
  const layer = (rotation?: number) => on({ id: 'r', kind: 'rect', fill: '#000', box: BOX, rotation } as TimelineLayer);

  it('the stored angle + the step, ONE edit of the rotation only', () => {
    expect(turnLayerEdit(layer(10), 1)).toEqual({ rotation: 11 });
    expect(turnLayerEdit(layer(), -15)).toEqual({ rotation: -15 });
  });

  it('wraps to (−180, 180]', () => {
    expect(turnLayerEdit(layer(175), 15)).toEqual({ rotation: -170 });
    expect(turnLayerEdit(layer(-179), -1)).toEqual({ rotation: 180 });
  });
});

describe('nudgeLayerEdit', () => {
  it('one OUTPUT pixel per press, ×10 with Shift, written to the own box', () => {
    const tl = timeline([chapter('c', [scene('s', 2, [text(BOX)])])]);
    const width = 1080;
    const one = nudgeLayerEdit(on(text(BOX)), { x: 1, y: 0 }, tl, false).box!;
    const ten = nudgeLayerEdit(on(text(BOX)), { x: 1, y: 0 }, tl, true).box!;
    expect((one.x - BOX.x) * width).toBeCloseTo(1, 9);
    expect((ten.x - BOX.x) * width).toBeCloseTo(10, 9);
  });
});

describe('cycleLayerOnScreen — Tab order of a layers panel (top-most first)', () => {
  const layers = ['a', 'b', 'c'].map((id) => on({ id, kind: 'rect', fill: '#000', box: BOX } as TimelineLayer));
  const keyOf = (l: LayerOnScreen) => l.layer.id;

  it('no selection: Tab ⇒ top-most, Shift+Tab ⇒ bottom-most', () => {
    expect(cycleLayerOnScreen(layers, null, 1, keyOf)?.layer.id).toBe('c');
    expect(cycleLayerOnScreen(layers, null, -1, keyOf)?.layer.id).toBe('a');
  });

  it('Tab goes down the stack and wraps; Shift+Tab goes up', () => {
    expect(cycleLayerOnScreen(layers, 'c', 1, keyOf)?.layer.id).toBe('b');
    expect(cycleLayerOnScreen(layers, 'a', 1, keyOf)?.layer.id).toBe('c');
    expect(cycleLayerOnScreen(layers, 'c', -1, keyOf)?.layer.id).toBe('a');
  });

  it('nothing on screen ⇒ null', () => {
    expect(cycleLayerOnScreen([], null, 1, keyOf)).toBeNull();
  });

  it('wrap: false ⇒ past either end is null (Tab leaves the frame — no keyboard trap)', () => {
    expect(cycleLayerOnScreen(layers, 'a', 1, keyOf, false)).toBeNull();
    expect(cycleLayerOnScreen(layers, 'c', -1, keyOf, false)).toBeNull();
    expect(cycleLayerOnScreen(layers, 'c', 1, keyOf, false)?.layer.id).toBe('b');
    expect(cycleLayerOnScreen(layers, null, 1, keyOf, false)?.layer.id).toBe('c');
  });
});
