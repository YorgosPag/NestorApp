/**
 * ADR-957 §3.26 — the person's layer edits as ONE JSON document: limits, the tolerant reader, the SAME object when
 * nothing is edited, and AUTO HEIGHT measured with the painter's own layout.
 */

import type { TimelineTextMeasure } from '../canvas-text-measure';
import {
  applyLayerEdit,
  EMPTY_LAYER_EDITS,
  LAYER_EDIT_LIMITS,
  layerEditKey,
  readLayerEdits,
  removeLayerEdit,
  withLayerEdits,
  withLayerTextHidden,
} from '../layer-edits';
import { fittingLineCount, textLayerMetrics } from '../paint-layers';
import { resolveLayerFontFamily } from '../video-font-loading';
import type { TimelineLayer, TimelineTextLayer, VideoTimeline } from '../timeline-types';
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

const KEY = layerEditKey('s', 't');
const editedText = (tl: VideoTimeline) => tl.chapters[0].scenes[0].layers.find((l) => l.id === 't') as TimelineTextLayer;

describe('layer edits — document', () => {
  it('no edits ⇒ the SAME timeline object (nothing re-rendered, nothing re-compared)', () => {
    const tl = reel([textLayer]);
    expect(withLayerEdits(tl, EMPTY_LAYER_EDITS, measure)).toBe(tl);
  });

  it('applyLayerEdit merges into the layer edit and clamps to the limits', () => {
    let doc = applyLayerEdit(EMPTY_LAYER_EDITS, KEY, { fontSize: 9, color: '#f00' });
    doc = applyLayerEdit(doc, KEY, { lineHeight: 0.1, box: { x: -5, y: 0, w: 0, h: 2 } });
    expect(doc.edits[KEY]).toEqual({
      fontSize: LAYER_EDIT_LIMITS.fontSize.max,
      color: '#f00',
      lineHeight: LAYER_EDIT_LIMITS.lineHeight.min,
      box: { x: 0, y: 0, w: LAYER_EDIT_LIMITS.minBoxSide, h: 1 },
    });
    expect(EMPTY_LAYER_EDITS.edits).toEqual({});
  });

  it('a box may hang over the edge, but a grabbable strip always stays inside the frame', () => {
    const doc = applyLayerEdit(EMPTY_LAYER_EDITS, KEY, { box: { x: 0.99, y: -0.9, w: 0.4, h: 0.5 } });
    const min = LAYER_EDIT_LIMITS.minBoxSide;
    expect(doc.edits[KEY].box).toEqual({ x: 1 - min, y: min - 0.5, w: 0.4, h: 0.5 });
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
    const doc = applyLayerEdit(EMPTY_LAYER_EDITS, KEY, { verticalAlign });
    expect(edge(editedText(withLayerEdits(reel([textLayer]), doc, measure)).box)).toBeCloseTo(expected, 12);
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

  it('a TURNED box keeps its centre inside the frame [0,1]² (the bounding box needs an aspect a change does not carry)', () => {
    const doc = applyLayerEdit(EMPTY_LAYER_EDITS, KEY, { box: { x: 0.99, y: -0.9, w: 0.4, h: 0.5 }, rotation: 30 });
    const box = doc.edits[KEY].box!;
    expect(box.w).toBe(0.4);
    expect(box.h).toBe(0.5);
    expect(box.x + box.w / 2).toBeCloseTo(1, 12);
    expect(box.y + box.h / 2).toBeCloseTo(0, 12);
    for (const inside of BOXES) {
      const b = applyLayerEdit(EMPTY_LAYER_EDITS, KEY, { box: inside, rotation: -135 }).edits[KEY].box!;
      expect(b.x + b.w / 2).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w / 2).toBeLessThanOrEqual(1);
      expect(b.y + b.h / 2).toBeGreaterThanOrEqual(0);
      expect(b.y + b.h / 2).toBeLessThanOrEqual(1);
    }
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
    doc = applyLayerEdit(doc, KEY, { rotation: -45 });
    const layers = withLayerEdits(tl, doc, measure).chapters[0].scenes[0].layers;
    expect(layers[1]).toEqual({ ...rect, rotation: 12 });
    expect(layers[0].rotation).toBe(-45);
    expect(layers[0].box.x).toBe(textLayer.box.x);
    expect(layers[0].box.w).toBe(textLayer.box.w);
  });
});
