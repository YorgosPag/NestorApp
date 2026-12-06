/**
 * ADR-957 §3.26 — the person's layer edits as ONE JSON document: limits, the tolerant reader, the SAME object when
 * nothing is edited, and AUTO HEIGHT measured with the painter's own layout.
 */

import { degToRad } from '@/lib/geometry/angle';
import { clipPolygonByConvex2D } from '@/lib/geometry/planar-polygon-clip';
import type { TimelineTextMeasure } from '../canvas-text-measure';
import {
  applyLayerEdit,
  applyVisibleLayerEdit,
  clampEditedBox,
  clampPlacedBox,
  EMPTY_LAYER_EDITS,
  LAYER_EDIT_LIMITS,
  layerEditKey,
  type LayerEdit,
  readLayerEdits,
  removeLayerEdit,
  withLayerEdits,
  withLayerTextHidden,
} from '../layer-edits';
import { fittingLineCount, textLayerMetrics } from '../paint-layers';
import { pointsBounds, turnedBoxCorners } from '../rotated-box';
import { resolveLayerFontFamily } from '../video-font-loading';
import type { TimelineBox, TimelineLayer, TimelineTextLayer, VideoTimeline } from '../timeline-types';
import { chapter, scene, timeline } from './timeline-fixtures';

/** 1 px per character per font pixel ÷ 2 — deterministic, family-blind. */
const measure: TimelineTextMeasure = (text, fontPx) => text.length * fontPx * 0.5;

const textLayer: TimelineTextLayer = {
  id: 't', kind: 'text', text: 'aaaa bbbb', fontSize: 0.02, fontWeight: 700, color: '#fff',
  align: 'start', verticalAlign: 'top', box: { x: 0.1, y: 0.2, w: 0.5, h: 0.3 },
};
const rect: TimelineLayer = { id: 'r', kind: 'rect', fill: '#000', box: { x: 0, y: 0, w: 1, h: 1 } };

function reel(layers: readonly TimelineLayer[]): VideoTimeline {
  return timeline([chapter('c', [scene('s', 2, layers)])]);
}

/** The reel fixture is 1080 × 1920. */
const REEL_ASPECT = 1080 / 1920;
const FRAME = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
/** Oracle: how far the turned box, cut by the frame, reaches along each axis. */
function shownExtent(box: { x: number; y: number; w: number; h: number }, radians: number, aspect: number) {
  const shown = clipPolygonByConvex2D(turnedBoxCorners(box, radians, aspect), FRAME);
  return shown.length === 0 ? { w: 0, h: 0 } : pointsBounds(shown);
}

const KEY = layerEditKey('s', 't');
const RECT_KEY = layerEditKey('s', 'r');
const editedText = (tl: VideoTimeline) => tl.chapters[0].scenes[0].layers.find((l) => l.id === 't') as TimelineTextLayer;
const appliedRect = (tl: VideoTimeline) => tl.chapters[0].scenes[0].layers.find((l) => l.id === 'r') as TimelineLayer;

describe('layer edits — document', () => {
  it('no edits ⇒ the SAME timeline object (nothing re-rendered, nothing re-compared)', () => {
    const tl = reel([textLayer]);
    expect(withLayerEdits(tl, EMPTY_LAYER_EDITS, measure)).toBe(tl);
  });

  it('applyLayerEdit merges into the layer edit and clamps to the SIZE limits (the position stays raw — §3.30 Δ5-Β)', () => {
    let doc = applyLayerEdit(EMPTY_LAYER_EDITS, KEY, { fontSize: 9, color: '#f00' });
    doc = applyLayerEdit(doc, KEY, { lineHeight: 0.1, box: { x: -5, y: 0, w: 0, h: 2 } });
    expect(doc.edits[KEY]).toEqual({
      fontSize: LAYER_EDIT_LIMITS.fontSize.max,
      color: '#f00',
      lineHeight: LAYER_EDIT_LIMITS.lineHeight.min,
      box: { x: -5, y: 0, w: LAYER_EDIT_LIMITS.minBoxSide, h: 1 },
    });
    expect(EMPTY_LAYER_EDITS.edits).toEqual({});
  });

  it('a box may hang over the edge, but a grabbable strip always stays inside the frame (judged when applied)', () => {
    const box = { x: 0.99, y: -0.9, w: 0.4, h: 0.5 };
    const doc = applyLayerEdit(EMPTY_LAYER_EDITS, RECT_KEY, { box });
    const min = LAYER_EDIT_LIMITS.minBoxSide;
    expect(doc.edits[RECT_KEY].box).toEqual(box);
    expect(appliedRect(withLayerEdits(reel([rect]), doc, measure)).box).toEqual({ x: 1 - min, y: min - 0.5, w: 0.4, h: 0.5 });
  });

  it('removeLayerEdit resets one layer; an absent key ⇒ the same document', () => {
    const doc = applyLayerEdit(EMPTY_LAYER_EDITS, KEY, { color: '#f00' });
    expect(removeLayerEdit(doc, KEY).edits).toEqual({});
    expect(removeLayerEdit(doc, 'x/y')).toBe(doc);
  });

  it('the document is plain JSON: a round trip reads back equal', () => {
    const doc = applyLayerEdit(EMPTY_LAYER_EDITS, KEY, { text: 'Γεια', fontId: 'roboto', fontWeight: 600, align: 'center' });
    expect(readLayerEdits(JSON.parse(JSON.stringify(doc)))).toEqual(doc);
  });

  it('tolerant reader: unknown version or shape ⇒ no edits; wrong-typed fields dropped, never coerced', () => {
    expect(readLayerEdits({ schemaVersion: 2, edits: { [KEY]: { color: '#f00' } } })).toBe(EMPTY_LAYER_EDITS);
    expect(readLayerEdits('nonsense')).toBe(EMPTY_LAYER_EDITS);
    const read = readLayerEdits({
      schemaVersion: 1,
      edits: { [KEY]: { color: 5, fontWeight: 650, fontId: 'comic', align: 'justify', fontSize: '0.1', text: 'ok', box: { x: 0 } } },
    });
    expect(read.edits[KEY]).toEqual({ text: 'ok' });
  });
});

describe('layer edits — applying (auto height)', () => {
  // Reel 1080×1920: fontSize 0.02 ⇒ 38,4 px, pitch 48 px; a char is 19,2 px ⇒ 0,5 × 1080 = 540 px holds 28 chars.
  const frameH = 1920;
  const pitch = (layer: TimelineTextLayer) => textLayerMetrics(layer, frameH).linePx / frameH;

  it('an edited text box is exactly as tall as its lines — and the painter fits exactly those lines in it', () => {
    const doc = applyLayerEdit(EMPTY_LAYER_EDITS, KEY, { text: 'one\ntwo\nthree' });
    const layer = editedText(withLayerEdits(reel([textLayer]), doc, measure));
    expect(layer.box.h).toBeCloseTo(3 * pitch(layer), 12);
    const { linePx } = textLayerMetrics(layer, frameH);
    expect(fittingLineCount(layer.box.h * frameH, linePx)).toBe(3);
  });

  it('a narrower box re-wraps and grows taller', () => {
    const doc = applyLayerEdit(EMPTY_LAYER_EDITS, KEY, { box: { ...textLayer.box, w: 0.1 } });
    const layer = editedText(withLayerEdits(reel([textLayer]), doc, measure));
    expect(layer.box.h).toBeCloseTo(2 * pitch(layer), 12);
  });

  it.each([
    ['top', (b: { y: number; h: number }) => b.y, 0.2],
    ['middle', (b: { y: number; h: number }) => b.y + b.h / 2, 0.35],
    ['bottom', (b: { y: number; h: number }) => b.y + b.h, 0.5],
  ] as const)('verticalAlign %s keeps that edge where it was', (verticalAlign, edge, expected) => {
    // Three lines ⇒ the box really changes height (§3.26: verticalAlign alone keeps the source box).
    const doc = applyLayerEdit(EMPTY_LAYER_EDITS, KEY, { verticalAlign, text: 'one\ntwo\nthree' });
    const layer = editedText(withLayerEdits(reel([textLayer]), doc, measure));
    expect(layer.box.h).toBeCloseTo(3 * pitch(layer), 12); // denominator: not the source height 0.3
    expect(edge(layer.box)).toBeCloseTo(expected, 12);
  });

  it('measures in the layer family the painter will use', () => {
    const families: (string | undefined)[] = [];
    const spy: TimelineTextMeasure = (t, px, w, family) => { families.push(family); return measure(t, px, w); };
    const doc = applyLayerEdit(EMPTY_LAYER_EDITS, KEY, { fontId: 'roboto' });
    withLayerEdits(reel([textLayer]), doc, spy);
    expect(new Set(families)).toEqual(new Set([resolveLayerFontFamily({ fontId: 'roboto' }, reel([textLayer]))]));
  });

  it('unedited layers keep their identity; a rect takes only the box', () => {
    const doc = applyLayerEdit(EMPTY_LAYER_EDITS, layerEditKey('s', 'r'), { box: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 }, color: '#f00' });
    const out = withLayerEdits(reel([textLayer, rect]), doc, measure).chapters[0].scenes[0].layers;
    expect(out[0]).toBe(textLayer);
    expect(out[1]).toEqual({ ...rect, box: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 } });
  });
});

describe('layer edits — auto height only when the LINES change (ADR-957 §3.26)', () => {
  const frameH = 1920;
  const pitch = (layer: TimelineTextLayer) => textLayerMetrics(layer, frameH).linePx / frameH;
  const applied = (source: TimelineTextLayer, patch: LayerEdit) =>
    editedText(withLayerEdits(reel([source]), applyLayerEdit(EMPTY_LAYER_EDITS, KEY, patch), measure));
  const sameBits = (a: TimelineBox, b: TimelineBox) => (['x', 'y', 'w', 'h'] as const).every((f) => Object.is(a[f], b[f]));
  const linesShown = (layer: TimelineTextLayer) =>
    fittingLineCount(layer.box.h * frameH, textLayerMetrics(layer, frameH).linePx);

  it('Τ1 · a change of colour alone keeps the source box, bit for bit', () => {
    expect(applied(textLayer, { fontSize: 0.021 }).box.h).toBeLessThan(textLayer.box.h / 2); // denominator: layout resizes
    const layer = applied(textLayer, { color: '#f00' });
    expect(layer.color).toBe('#f00');
    expect(sameBits(layer.box, textLayer.box)).toBe(true);
  });

  it('Τ2 · a source that cuts its lines still cuts them after a change of colour (no hidden line revealed)', () => {
    const cut: TimelineTextLayer = { ...textLayer, text: 'one\ntwo\nthree', box: { ...textLayer.box, h: 1.5 * pitch(textLayer) } };
    expect(linesShown(cut)).toBe(1);
    expect(linesShown(applied(cut, { fontWeight: 400 }))).toBe(3); // denominator: a layout change re-lays all three
    expect(linesShown(applied(cut, { color: '#f00' }))).toBe(1);
  });

  const KEEPS_THE_BOX: readonly (readonly [string, LayerEdit])[] = [
    ['align', { align: 'center' }],
    ['verticalAlign', { verticalAlign: 'bottom' }],
    ['a move', { box: { ...textLayer.box, x: 0.2, y: 0.3 } }],
    ['a turn', { rotation: 30 }],
  ];
  it.each(KEEPS_THE_BOX)('Τ3 · %s alone keeps the source height', (_name, patch) => {
    expect(Object.is(applied(textLayer, patch).box.h, textLayer.box.h)).toBe(true);
  });

  it('Τ4 · a layout field set to the value the source already has is NOT a change of the lines', () => {
    const same: readonly LayerEdit[] = [
      { text: textLayer.text },
      { fontSize: textLayer.fontSize },
      { fontWeight: textLayer.fontWeight },
    ];
    for (const patch of same) expect(sameBits(applied(textLayer, patch).box, textLayer.box)).toBe(true);
  });

  it('Τ5 · a side handle that drags only the height still hands the height to the lines (H is never typed)', () => {
    const layer = applied(textLayer, { box: { ...textLayer.box, h: 0.4 } });
    expect(layer.box.h).toBeCloseTo(pitch(layer), 12);
  });
});

describe('layer edits — no empty change, preview-only hiding (§3.27)', () => {
  it('applying what is already there ⇒ the SAME document (the history records no empty step)', () => {
    const doc = applyLayerEdit(EMPTY_LAYER_EDITS, KEY, { box: { x: 0.1, y: 0.1, w: 0.3, h: 0.2 }, text: 'α' });
    expect(applyLayerEdit(doc, KEY, { box: { x: 0.1, y: 0.1, w: 0.3, h: 0.2 } })).toBe(doc);
    expect(applyLayerEdit(doc, KEY, { text: 'α' })).toBe(doc);
    expect(applyLayerEdit(doc, KEY, { text: 'β' })).not.toBe(doc);
  });

  it('withLayerTextHidden blanks only that text layer; no key or no such layer ⇒ the SAME timeline', () => {
    const tl = reel([textLayer, rect]);
    expect(withLayerTextHidden(tl, null)).toBe(tl);
    expect(withLayerTextHidden(tl, layerEditKey('s', 'r'))).toBe(tl);
    expect(withLayerTextHidden(tl, layerEditKey('x', 't'))).toBe(tl);
    const hidden = withLayerTextHidden(tl, KEY);
    expect(editedText(hidden).text).toBe('');
    expect(hidden.chapters[0].scenes[0].layers[1]).toBe(rect);
    expect(editedText(tl).text).toBe('aaaa bbbb');
  });
});

const BOXES_OUTSIDE = [
  { x: 0.99, y: -0.9, w: 0.4, h: 0.5 },
  { x: -5, y: 0, w: 0, h: 2 },
  { x: -0.35, y: 0.97, w: 0.03, h: 0.7 },
  { x: 0.3, y: 0.3, w: 1.7, h: 0.015 },
];

describe('layer edits — rotation (ADR-957 §3.30, Φ3)', () => {
  const BOXES = [
    { x: 0.99, y: -0.9, w: 0.4, h: 0.5 },
    { x: -5, y: 0, w: 0, h: 2 },
    { x: 0.1, y: 0.2, w: 0.5, h: 0.3 },
    { x: -0.35, y: 0.97, w: 0.03, h: 0.7 },
    { x: 0.3, y: 0.3, w: 1.7, h: 0.015 },
  ];

  it('rotation 0 clamps a box to the SAME bits as no rotation at all (characterisation)', () => {
    for (const box of BOXES) {
      const plain = applyLayerEdit(EMPTY_LAYER_EDITS, KEY, { box }).edits[KEY].box!;
      const turned = applyLayerEdit(EMPTY_LAYER_EDITS, KEY, { box, rotation: 0 }).edits[KEY].box!;
      for (const field of ['x', 'y', 'w', 'h'] as const) expect(Object.is(turned[field], plain[field])).toBe(true);
    }
  });

  it('a TURNED edit keeps its raw position in the document; the applied layer shows ≥ minBoxSide per axis', () => {
    const box = { x: 0.99, y: -0.9, w: 0.4, h: 0.5 };
    const doc = applyLayerEdit(EMPTY_LAYER_EDITS, RECT_KEY, { box, rotation: 30 });
    expect(doc.edits[RECT_KEY].box).toEqual(box);
    const applied = appliedRect(withLayerEdits(reel([rect]), doc, measure));
    expect(applied.box).toEqual(clampPlacedBox(box, degToRad(30), REEL_ASPECT));
    const shown = shownExtent(applied.box, degToRad(30), REEL_ASPECT);
    expect(shown.w).toBeGreaterThanOrEqual(LAYER_EDIT_LIMITS.minBoxSide);
    expect(shown.h).toBeGreaterThanOrEqual(LAYER_EDIT_LIMITS.minBoxSide);
  });

  it('a turn that wraps to 0 (360°) clamps like an unturned box', () => {
    const box = { x: 0.99, y: -0.9, w: 0.4, h: 0.5 };
    const doc = applyLayerEdit(EMPTY_LAYER_EDITS, KEY, { box, rotation: 360 });
    expect(doc.edits[KEY]).toEqual({ box: applyLayerEdit(EMPTY_LAYER_EDITS, KEY, { box }).edits[KEY].box, rotation: 0 });
  });

  it('the stored angle is normalised to (-180, 180]; the reader keeps finite numbers only', () => {
    expect(applyLayerEdit(EMPTY_LAYER_EDITS, KEY, { rotation: 270 }).edits[KEY].rotation).toBe(-90);
    expect(applyLayerEdit(EMPTY_LAYER_EDITS, KEY, { rotation: -180 }).edits[KEY].rotation).toBe(180);
    const read = readLayerEdits({ schemaVersion: 1, edits: { [KEY]: { rotation: 540 }, 'a/b': { rotation: '45' }, 'c/d': { rotation: Infinity } } });
    expect(read.edits[KEY]).toEqual({ rotation: 180 });
    expect(read.edits['a/b']).toEqual({});
    expect(read.edits['c/d']).toEqual({});
  });

  it('the turn lands on the layer for every kind; a rotation-only edit keeps the box', () => {
    const tl = reel([textLayer, rect]);
    let doc = applyLayerEdit(EMPTY_LAYER_EDITS, layerEditKey('s', 'r'), { rotation: 12 });
    // Text that changes ⇒ auto height (§3.26: a turn alone keeps the box), so K7 below really runs.
    doc = applyLayerEdit(doc, KEY, { rotation: -45, text: 'aaaa\nbbbb' });
    const layers = withLayerEdits(tl, doc, measure).chapters[0].scenes[0].layers;
    expect(layers[1]).toEqual({ ...rect, rotation: 12 });
    expect(layers[0].rotation).toBe(-45);
    // K7: auto height keeps the TOP EDGE put along the box's own axes — both top corners, not only one.
    const before = turnedBoxCorners(textLayer.box, degToRad(-45), REEL_ASPECT);
    const after = turnedBoxCorners(layers[0].box, degToRad(-45), REEL_ASPECT);
    for (const corner of [0, 1]) {
      expect(after[corner].x).toBeCloseTo(before[corner].x, 12);
      expect(after[corner].y).toBeCloseTo(before[corner].y, 12);
    }
    expect(layers[0].box.x).not.toBeCloseTo(textLayer.box.x, 6);
    expect(layers[0].box.w).toBe(textLayer.box.w);
  });
});

describe('layer edits — placement of a turned box (ADR-957 §3.30 Δ5-Β)', () => {
  const ASPECTS = [16 / 9, 9 / 16];
  const OUTSIDE_CENTRES = [
    [-1, 0.5], [2, 0.5], [0.5, -1], [0.5, 2], [-1, -1], [2, -1], [-1, 2], [2, 2],
  ] as const;
  const boxAt = (cx: number, cy: number, w = 0.3, h = 0.1) => ({ x: cx - w / 2, y: cy - h / 2, w, h });
  const towardCentre = (box: { x: number; y: number; w: number; h: number }, t: number) => ({
    ...box,
    x: box.x + t * (0.5 - (box.x + box.w / 2)),
    y: box.y + t * (0.5 - (box.y + box.h / 2)),
  });
  /** Required per axis: min(minBoxSide, what the box shows when centred). */
  const required = (box: { x: number; y: number; w: number; h: number }, radians: number, aspect: number) => {
    const centred = shownExtent(towardCentre(box, 1), radians, aspect);
    const min = LAYER_EDIT_LIMITS.minBoxSide;
    return { w: Math.min(min, centred.w), h: Math.min(min, centred.h) };
  };

  it('(β) every angle 0..345/15°, every side and corner: the visible part meets the requirement, with the LEAST move', () => {
    for (const aspect of ASPECTS) {
      for (let deg = 15; deg < 360; deg += 15) {
        const radians = degToRad(deg);
        for (const [cx, cy] of OUTSIDE_CENTRES) {
          const box = boxAt(cx, cy);
          const need = required(box, radians, aspect);
          const meets = (t: number) => {
            const shown = shownExtent(towardCentre(box, t), radians, aspect);
            return shown.w >= need.w && shown.h >= need.h;
          };
          // Monotone along the line: once it shows enough, moving further in never shows less.
          let reached = false;
          for (let step = 0; step <= 100; step += 1) {
            const ok = meets(step / 100);
            if (reached) expect({ deg, aspect, cx, cy, step, ok }).toEqual({ deg, aspect, cx, cy, step, ok: true });
            reached ||= ok;
          }
          const placed = clampPlacedBox(box, radians, aspect);
          const shown = shownExtent(placed, radians, aspect);
          expect(shown.w).toBeGreaterThanOrEqual(need.w);
          expect(shown.h).toBeGreaterThanOrEqual(need.h);
          // Least move: the fraction of the way it went (along the axis it moved more) minus a hair does NOT meet it.
          const t = Math.abs(0.5 - cx) >= Math.abs(0.5 - cy)
            ? (placed.x + placed.w / 2 - cx) / (0.5 - cx)
            : (placed.y + placed.h / 2 - cy) / (0.5 - cy);
          expect(meets(t - 1e-6)).toBe(false);
        }
      }
    }
  });

  it('what a box can show at all is the limit: minBoxSide tall, turned 90° in 16:9, is never minBoxSide across', () => {
    const min = LAYER_EDIT_LIMITS.minBoxSide;
    const box = boxAt(3, 0.5, 0.3, min);
    const need = required(box, degToRad(90), 16 / 9);
    expect(need.w).toBeCloseTo(min / (16 / 9), 12);
    const shown = shownExtent(clampPlacedBox(box, degToRad(90), 16 / 9), degToRad(90), 16 / 9);
    expect(shown.w).toBeGreaterThanOrEqual(need.w);
    expect(shown.h).toBeGreaterThanOrEqual(need.h);
  });

  it('a turned box that already shows enough stays put — the SAME object', () => {
    const box = boxAt(0.5, 0.5);
    expect(clampPlacedBox(box, degToRad(30), 16 / 9)).toBe(box);
  });

  it('(γ) unturned: the applied timeline keeps the old bits (clamp → auto height)', () => {
    for (const box of BOXES_OUTSIDE) {
      const doc = applyLayerEdit(EMPTY_LAYER_EDITS, RECT_KEY, { box });
      const applied = appliedRect(withLayerEdits(reel([rect]), doc, measure)).box;
      const old = clampEditedBox(box);
      for (const field of ['x', 'y', 'w', 'h'] as const) expect(Object.is(applied[field], old[field])).toBe(true);
    }
  });

  it('a text layer TURNED by its source is placed even when the edit changes only the text (K7 resizes it)', () => {
    // −90°: the local TOP edge is the shape's left side on screen, at x = 0.995; K7 keeps it there and grows to the right.
    const h = 0.02;
    const box = { x: 0.995 + h / 2 / REEL_ASPECT - 0.25, y: 0.4, w: 0.5, h };
    const edge: TimelineTextLayer = { ...textLayer, rotation: -90, box };
    const doc = applyLayerEdit(EMPTY_LAYER_EDITS, KEY, { text: 'one\ntwo\nthree\nfour\nfive', fontSize: 0.1 });
    const applied = editedText(withLayerEdits(reel([edge]), doc, measure));
    const shown = shownExtent(applied.box, degToRad(-90), REEL_ASPECT);
    expect(applied.box.h).toBeGreaterThan(0.1); // it really grew
    // Denominator: K7 alone (same size, local top edge still at x = 0.995, centre y unchanged) shows too little.
    const unsettled = { x: 0.995 + applied.box.h / 2 / REEL_ASPECT - 0.25, y: 0.41 - applied.box.h / 2, w: 0.5, h: applied.box.h };
    expect(shownExtent(unsettled, degToRad(-90), REEL_ASPECT).w).toBeLessThan(LAYER_EDIT_LIMITS.minBoxSide);
    expect(shown.w).toBeGreaterThanOrEqual(LAYER_EDIT_LIMITS.minBoxSide);
    expect(shown.h).toBeGreaterThanOrEqual(LAYER_EDIT_LIMITS.minBoxSide);
  });

  it('a layer that arrives TURNED from its source is judged turned, even when the edit carries only a box', () => {
    const turnedRect: TimelineLayer = { ...rect, rotation: 30 };
    const box = { x: 0.99, y: -0.9, w: 0.4, h: 0.5 };
    const doc = applyLayerEdit(EMPTY_LAYER_EDITS, RECT_KEY, { box });
    const applied = appliedRect(withLayerEdits(reel([turnedRect]), doc, measure)).box;
    expect(applied).toEqual(clampPlacedBox(box, degToRad(30), REEL_ASPECT));
    expect(applied).not.toEqual(clampEditedBox(box));
  });
});

describe('layer edits — ONE placement rule: only a change of applied geometry places (ADR-957 §3.30 Δ5-Β, #2/#3)', () => {
  const frameH = 1920;
  const oneLine = (layer: TimelineTextLayer, lines: number) => (lines * textLayerMetrics(layer, frameH).linePx) / frameH;
  const visibleY = (b: { y: number; h: number }) => Math.min(b.y + b.h, 1) - Math.max(b.y, 0);

  it('(α) unturned, inside the limits: the SAME bits as the old order (clamp → auto height)', () => {
    const plain = editedText(withLayerEdits(reel([textLayer]), applyLayerEdit(EMPTY_LAYER_EDITS, KEY, { text: 'one\ntwo\nthree' }), measure));
    expect([Object.is(plain.box.x, 0.1), Object.is(plain.box.y, 0.2), Object.is(plain.box.w, 0.5)]).toEqual([true, true, true]);
    expect(Object.is(plain.box.h, oneLine(plain, 3))).toBe(true);
    const box = { x: 0.1, y: 0.2, w: 0.3, h: 0.2 };
    const boxed = editedText(withLayerEdits(reel([textLayer]), applyLayerEdit(EMPTY_LAYER_EDITS, KEY, { box, text: 'α' }), measure));
    expect([Object.is(boxed.box.x, box.x), Object.is(boxed.box.y, box.y), Object.is(boxed.box.w, box.w)]).toEqual([true, true, true]);
  });

  it('(α2) an auto height shorter than minBoxSide (small font) keeps its height — placement moves, never resizes', () => {
    const doc = applyLayerEdit(EMPTY_LAYER_EDITS, KEY, { text: 'a', fontSize: 0.01 });
    const layer = editedText(withLayerEdits(reel([textLayer]), doc, measure));
    expect(layer.box.h).toBeLessThan(LAYER_EDIT_LIMITS.minBoxSide);
    expect(Object.is(layer.box.h, oneLine(layer, 1))).toBe(true);
  });

  it('(β) counter-example of the old order: a box out of the limits is judged on its FINAL height, not the old one', () => {
    const box = { x: 0.1, y: -0.5, w: 0.3, h: 0.3 };
    const layer = editedText(withLayerEdits(reel([textLayer]), applyLayerEdit(EMPTY_LAYER_EDITS, KEY, { box, text: 'a' }), measure));
    // Denominator: clamping with the OLD height first, then shrinking to one line from the top, shows nothing at all.
    expect(clampEditedBox(box).y + layer.box.h).toBeLessThanOrEqual(0);
    expect(visibleY(layer.box)).toBeGreaterThanOrEqual(LAYER_EDIT_LIMITS.minBoxSide - 1e-12);
  });

  it('(γ) a change of STYLE alone never moves a layer — even a turned one its source left at the edge', () => {
    const h = oneLine(textLayer, 1);
    const box = { x: 0.995 + h / 2 / REEL_ASPECT - 0.25, y: 0.4, w: 0.5, h };
    const edge: TimelineTextLayer = { ...textLayer, rotation: -90, box };
    expect(shownExtent(box, degToRad(-90), REEL_ASPECT).w).toBeLessThan(LAYER_EDIT_LIMITS.minBoxSide); // denominator
    const applied = editedText(withLayerEdits(reel([edge]), applyLayerEdit(EMPTY_LAYER_EDITS, KEY, { color: '#f00' }), measure));
    expect(applied.color).toBe('#f00');
    expect(applied.box).toEqual(box);
  });

  it('(δ) unturned, a text-only edit that shrinks the box out of the frame is placed (the class closed for every angle)', () => {
    const source: TimelineTextLayer = { ...textLayer, box: { x: 0.1, y: -0.28, w: 0.5, h: 0.3 } };
    expect(visibleY(source.box)).toBeGreaterThanOrEqual(LAYER_EDIT_LIMITS.minBoxSide - 1e-12);
    const layer = editedText(withLayerEdits(reel([source]), applyLayerEdit(EMPTY_LAYER_EDITS, KEY, { text: 'a' }), measure));
    expect(source.box.y + layer.box.h).toBeLessThanOrEqual(0); // the top edge alone would leave it out of the frame
    expect(visibleY(layer.box)).toBeGreaterThanOrEqual(LAYER_EDIT_LIMITS.minBoxSide - 1e-12);
  });
});

describe('applyVisibleLayerEdit — a step only when the APPLIED layer changes (ADR-957 §3.30)', () => {
  const source = { x: 0.1, y: 0.1, w: 0.3, h: 0.3 };
  const view = { timeline: reel([textLayer, { ...rect, box: source }]), measure };

  it('a turn the magnet brings back to 0, on an unturned source ⇒ the SAME document', () => {
    expect(applyLayerEdit(EMPTY_LAYER_EDITS, RECT_KEY, { rotation: 0 })).not.toBe(EMPTY_LAYER_EDITS); // denominator
    expect(applyVisibleLayerEdit(EMPTY_LAYER_EDITS, RECT_KEY, { rotation: 0 }, view)).toBe(EMPTY_LAYER_EDITS);
  });

  it('a box already held at the edge, dragged further out ⇒ the SAME document (the raw position is not a change)', () => {
    const doc = applyLayerEdit(EMPTY_LAYER_EDITS, RECT_KEY, { box: { ...source, x: 2 } });
    const further = { box: { ...source, x: 3 } };
    expect(applyLayerEdit(doc, RECT_KEY, further)).not.toBe(doc); // denominator
    expect(applyVisibleLayerEdit(doc, RECT_KEY, further, view)).toBe(doc);
  });

  it('a move that lands back on the source box ⇒ the SAME document', () => {
    expect(applyVisibleLayerEdit(EMPTY_LAYER_EDITS, RECT_KEY, { box: { ...source } }, view)).toBe(EMPTY_LAYER_EDITS);
  });

  it('a visible change ⇒ exactly the document of applyLayerEdit', () => {
    const patch = { box: { ...source, x: 0.2 } };
    expect(applyVisibleLayerEdit(EMPTY_LAYER_EDITS, RECT_KEY, patch, view)).toEqual(applyLayerEdit(EMPTY_LAYER_EDITS, RECT_KEY, patch));
    expect(applyVisibleLayerEdit(EMPTY_LAYER_EDITS, KEY, { color: '#f00' }, view).edits[KEY]).toEqual({ color: '#f00' });
  });

  it('a key with no layer in the view ⇒ applyLayerEdit as is', () => {
    expect(applyVisibleLayerEdit(EMPTY_LAYER_EDITS, 's/gone', { rotation: 0 }, view).edits['s/gone']).toEqual({ rotation: 0 });
  });
});
