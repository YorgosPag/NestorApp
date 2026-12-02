/**
 * ADR-957 §3.1 — CPU readback: row order (readPixels starts bottom-left) and context selection.
 */

import { createCanvasFrameReader, flipRowsInto } from '../canvas-frame-readback';
import type { VideoFrameCanvas } from '../video-encoding-types';

/** 2×3 RGBA image whose every byte of row `r` equals `r + 1`. */
function rowsImage(width: number, height: number): Uint8Array {
  const img = new Uint8Array(width * height * 4);
  for (let r = 0; r < height; r++) img.fill(r + 1, r * width * 4, (r + 1) * width * 4);
  return img;
}

function rowValues(img: Uint8Array, width: number, height: number): number[] {
  return Array.from({ length: height }, (_, r) => img[r * width * 4]!);
}

function fakeCanvas(contexts: Record<string, unknown>, width = 2, height = 3): VideoFrameCanvas {
  return {
    width,
    height,
    getContext: (kind: string) => contexts[kind] ?? null,
  } as unknown as VideoFrameCanvas;
}

describe('flipRowsInto', () => {
  it('reverses row order and keeps each row intact', () => {
    const src = rowsImage(2, 3);
    const out = new Uint8Array(src.length);
    flipRowsInto(src, out, 2, 3);
    expect(rowValues(out, 2, 3)).toEqual([3, 2, 1]);
    expect(Array.from(out.subarray(0, 8))).toEqual(new Array(8).fill(3));
  });
});

describe('createCanvasFrameReader', () => {
  it('reads WebGL pixels and returns them upright', () => {
    const readPixels = jest.fn((_x: number, _y: number, w: number, h: number, _f: number, _t: number, buf: Uint8Array) => {
      buf.set(rowsImage(w, h));
    });
    const gl = { RGBA: 0x1908, UNSIGNED_BYTE: 0x1401, readPixels };
    const reader = createCanvasFrameReader(fakeCanvas({ webgl2: gl }));
    const frame = reader.read();
    expect(readPixels).toHaveBeenCalledWith(0, 0, 2, 3, gl.RGBA, gl.UNSIGNED_BYTE, expect.any(Uint8Array));
    expect(rowValues(frame, 2, 3)).toEqual([3, 2, 1]);
  });

  it('falls back to WebGL1 when no WebGL2 context exists', () => {
    const gl = { RGBA: 1, UNSIGNED_BYTE: 2, readPixels: jest.fn() };
    createCanvasFrameReader(fakeCanvas({ webgl: gl })).read();
    expect(gl.readPixels).toHaveBeenCalledTimes(1);
  });

  it('reads a 2D canvas without flipping (already top-left)', () => {
    const ctx = { getImageData: jest.fn(() => ({ data: rowsImage(2, 3) })) };
    const frame = createCanvasFrameReader(fakeCanvas({ '2d': ctx })).read();
    expect(rowValues(frame, 2, 3)).toEqual([1, 2, 3]);
  });

  it('rejects a canvas without pixels or without a readable context', () => {
    expect(() => createCanvasFrameReader(fakeCanvas({}, 0, 3))).toThrow(RangeError);
    expect(() => createCanvasFrameReader(fakeCanvas({}))).toThrow(/no readable context/);
  });
});
