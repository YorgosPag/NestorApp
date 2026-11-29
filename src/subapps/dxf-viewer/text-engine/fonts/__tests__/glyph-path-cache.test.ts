/**
 * ADR-530 — glyph-path-cache unit tests.
 *
 * Verifies that Path2D runs are built once per (fontName, text) at the reference
 * em size and reused on subsequent calls (zoom-stable cache).
 */

jest.mock('../glyph-renderer', () => ({
  stringToPath2D: jest.fn(() => new Path2D()),
  measureText: jest.fn(() => ({ width: 60, ascent: 80, descent: 20 })),
}));

import { getGlyphRun, clearGlyphPathCache, GLYPH_REFERENCE_SIZE } from '../glyph-path-cache';
import { stringToPath2D, measureText } from '../glyph-renderer';
import type { Font } from 'opentype.js';

const font = {} as Font;
const buildMock = stringToPath2D as jest.Mock;
const measureMock = measureText as jest.Mock;

describe('glyph-path-cache (ADR-530)', () => {
  beforeEach(() => {
    clearGlyphPathCache();
    buildMock.mockClear();
    measureMock.mockClear();
  });

  // ADR-922 §5.1 — το `path` χτίζεται στην ΠΡΩΤΗ ανάγνωση· `paint` = ό,τι κάνει ο ζωγράφος.
  const paint = (fontName: string, text: string, tracking?: number) =>
    getGlyphRun(font, fontName, text, tracking).path;

  it('builds a run once and reuses it for the same (fontName, text)', () => {
    const a = getGlyphRun(font, 'Liberation Sans', 'HELLO');
    const b = getGlyphRun(font, 'Liberation Sans', 'HELLO');
    expect(a).toBe(b);
    expect(a.path).toBe(b.path);
    expect(a.path).toBe(a.path);
    expect(buildMock).toHaveBeenCalledTimes(1);
    expect(measureMock).toHaveBeenCalledTimes(1);
  });

  it('builds separate runs for different text', () => {
    paint('Liberation Sans', 'A');
    paint('Liberation Sans', 'B');
    expect(buildMock).toHaveBeenCalledTimes(2);
  });

  it('builds separate runs for different fonts', () => {
    paint('Liberation Sans', 'A');
    paint('Liberation Mono', 'A');
    expect(buildMock).toHaveBeenCalledTimes(2);
  });

  it('builds the path at the reference em size (tracking 1 by default)', () => {
    paint('Liberation Sans', 'X');
    expect(buildMock).toHaveBeenCalledWith(font, 'X', 0, 0, GLYPH_REFERENCE_SIZE, 1);
  });

  it('keys on tracking — a different factor rebuilds a distinct run', () => {
    paint('Liberation Sans', 'A', 1);
    paint('Liberation Sans', 'A', 2);
    expect(buildMock).toHaveBeenCalledWith(font, 'A', 0, 0, GLYPH_REFERENCE_SIZE, 2);
    expect(buildMock).toHaveBeenCalledTimes(2);
  });

  it('clearGlyphPathCache forces a rebuild', () => {
    paint('Liberation Sans', 'A');
    clearGlyphPathCache();
    paint('Liberation Sans', 'A');
    expect(buildMock).toHaveBeenCalledTimes(2);
  });

  // ADR-922 §5.1 — η ΜΕΤΡΗΣΗ δεν χτίζει ποτέ Path2D: αυτό κάνει τη διάταξη φορητή στον server
  // (όπου `Path2D` δεν υπάρχει) και γλιτώνει τον browser από κατασκευή που κανείς δεν διαβάζει.
  it('measuring only (metrics) never builds the Path2D', () => {
    const run = getGlyphRun(font, 'Liberation Sans', 'MEASURE');
    expect(run.metrics.width).toBe(60);
    expect(measureMock).toHaveBeenCalledTimes(1);
    expect(buildMock).not.toHaveBeenCalled();
  });
});
