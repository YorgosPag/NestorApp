/**
 * ADR-957 §3.28 (Φ2β) — what the layer properties panel reads and writes: a layer found by KEY, output pixels ↔
 * frame fractions as ONE round-trip conversion, only the weights a typeface really has, and a colour the picker can
 * take (or `null`, never a guess).
 */

import type { TimelineLayer } from '../timeline-types';
import { layerByKey } from '../layer-edits';
import {
  boxFromOutputPixels,
  boxToOutputPixels,
  fontChangePatch,
  fontSizeFromOutputPixels,
  fontSizeToOutputPixels,
  nearestFontWeight,
  toHexColour,
  videoFontWeights,
} from '../layer-properties';
import { chapter, scene, timeline } from './timeline-fixtures';

const REEL = { width: 1080, height: 1920 };
const TEXT: TimelineLayer = {
  id: 't', kind: 'text', text: 'Γεια', fontSize: 0.05, fontWeight: 400, color: '#fff',
  align: 'start', verticalAlign: 'top', box: { x: 0.1, y: 0.1, w: 0.4, h: 0.2 },
};
const RECT: TimelineLayer = { id: 'r', kind: 'rect', fill: '#000', box: { x: 0.6, y: 0.6, w: 0.3, h: 0.3 } };
const TL = timeline([chapter('c1', [scene('s1', 2, [TEXT])]), chapter('c2', [scene('s2', 2, [RECT])])]);

describe('layerByKey', () => {
  it('finds a layer by `sceneId/layerId`, in any chapter', () => {
    expect(layerByKey(TL, 's1/t')).toBe(TEXT);
    expect(layerByKey(TL, 's2/r')).toBe(RECT);
  });

  it('a stale key (layer gone, or a layer of another scene) ⇒ null', () => {
    expect(layerByKey(TL, 's1/gone')).toBeNull();
    expect(layerByKey(TL, 's1/r')).toBeNull();
  });
});

describe('output pixels ↔ frame fractions', () => {
  it('a box in whole output pixels (x/w of the width, y/h of the height)', () => {
    expect(boxToOutputPixels({ x: 0.1, y: 0.25, w: 0.5, h: 0.125 }, REEL)).toEqual({ x: 108, y: 480, w: 540, h: 240 });
  });

  it('a number the person reads is a number they can type back (round trip)', () => {
    const px = { x: 123, y: 457, w: 601, h: 99 };
    expect(boxToOutputPixels(boxFromOutputPixels(px, REEL), REEL)).toEqual(px);
  });

  it('font size is a fraction of the frame HEIGHT, both ways', () => {
    expect(fontSizeToOutputPixels(0.05, REEL)).toBe(96);
    expect(fontSizeToOutputPixels(fontSizeFromOutputPixels(77, REEL), REEL)).toBe(77);
  });
});

describe('videoFontWeights', () => {
  it('Liberation Sans ships only 400 and 700', () => {
    expect(videoFontWeights('liberation-sans')).toEqual([400, 700]);
  });

  it('Roboto (variable 100–900) offers every weight', () => {
    expect(videoFontWeights('roboto')).toEqual([400, 500, 600, 700, 800]);
  });

  it('no registered typeface (the timeline family) ⇒ every weight', () => {
    expect(videoFontWeights(undefined)).toEqual([400, 500, 600, 700, 800]);
  });
});

describe('nearestFontWeight · fontChangePatch', () => {
  it('a weight the typeface lacks moves to the nearest real one; a tie ⇒ the lighter', () => {
    expect(nearestFontWeight('liberation-sans', 600)).toBe(700);
    expect(nearestFontWeight('liberation-sans', 500)).toBe(400);
    expect(nearestFontWeight('liberation-sans', 800)).toBe(700);
  });

  it('600 → Liberation Sans carries fontWeight 700 in the SAME patch', () => {
    expect(fontChangePatch({ fontWeight: 600 }, 'liberation-sans')).toEqual({ fontId: 'liberation-sans', fontWeight: 700 });
  });

  it('a weight the new typeface has ⇒ only the typeface', () => {
    expect(fontChangePatch({ fontWeight: 700 }, 'liberation-sans')).toEqual({ fontId: 'liberation-sans' });
    expect(fontChangePatch({ fontWeight: 600 }, 'roboto')).toEqual({ fontId: 'roboto' });
  });
});

describe('toHexColour', () => {
  it('#rrggbb stays (lower case); #rgb expands', () => {
    expect(toHexColour('#A1B2C3')).toBe('#a1b2c3');
    expect(toHexColour('#ABC')).toBe('#aabbcc');
  });

  it('another CSS form ⇒ null (never a guessed colour)', () => {
    expect(toHexColour('rgba(0, 0, 0, 0.5)')).toBeNull();
    expect(toHexColour('white')).toBeNull();
    expect(toHexColour('#abcd')).toBeNull();
  });
});
