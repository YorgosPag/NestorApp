/**
 * ADR-957 §3.1 — CPU readback of a caller-painted canvas.
 *
 * WHY: a `VideoFrame` that lives on the GPU (any GPU-backed canvas, 2D or WebGL) froze the
 * `VideoEncoder` with NO error on a weak GPU and then killed the WebGL context (handoff-4 §1,
 * measured). Pixels copied to CPU memory first (`readPixels` / `getImageData`) encoded 10/10
 * frames at 1080p with WebGL alive. A "GPU first, CPU on failure" policy is not possible: the
 * failure is a silent hang, and by the time a watchdog fires the context may already be lost.
 *
 * Output: tightly packed RGBA, top-left origin, one reused buffer (no per-frame allocation).
 */

import type { VideoFrameCanvas } from './video-encoding-types';

export interface CanvasFrameReader {
  readonly width: number;
  readonly height: number;
  /** Copies the current canvas pixels; the returned buffer is reused by the next call. */
  read(): Uint8Array;
}

type AnyWebGLContext = WebGLRenderingContext | WebGL2RenderingContext;
type Any2DContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const RGBA_BYTES = 4;

/**
 * Reverses row order of a tightly packed RGBA image (`readPixels` starts bottom-left).
 * Pure; exported for tests.
 */
export function flipRowsInto(source: Uint8Array, target: Uint8Array, width: number, height: number): void {
  const rowBytes = width * RGBA_BYTES;
  for (let row = 0; row < height; row++) {
    const from = row * rowBytes;
    target.set(source.subarray(from, from + rowBytes), (height - 1 - row) * rowBytes);
  }
}

function getWebGLContext(canvas: VideoFrameCanvas): AnyWebGLContext | null {
  // `getContext` returns the EXISTING context of that kind and null for another kind.
  const gl2 = canvas.getContext('webgl2') as WebGL2RenderingContext | null;
  if (gl2) return gl2;
  return canvas.getContext('webgl') as WebGLRenderingContext | null;
}

function createWebGLReader(gl: AnyWebGLContext, width: number, height: number): CanvasFrameReader {
  const raw = new Uint8Array(width * height * RGBA_BYTES);
  const upright = new Uint8Array(raw.length);
  return {
    width,
    height,
    read() {
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, raw);
      flipRowsInto(raw, upright, width, height);
      return upright;
    },
  };
}

function create2DReader(ctx: Any2DContext, width: number, height: number): CanvasFrameReader {
  const buffer = new Uint8Array(width * height * RGBA_BYTES);
  return {
    width,
    height,
    read() {
      buffer.set(ctx.getImageData(0, 0, width, height).data);
      return buffer;
    },
  };
}

/** Reader for the context the caller already painted on (WebGL2 → WebGL → 2D). */
export function createCanvasFrameReader(canvas: VideoFrameCanvas): CanvasFrameReader {
  const { width, height } = canvas;
  if (width <= 0 || height <= 0) {
    throw new RangeError('createCanvasFrameReader: canvas has no pixels');
  }
  const gl = getWebGLContext(canvas);
  if (gl) return createWebGLReader(gl, width, height);
  const ctx = canvas.getContext('2d') as Any2DContext | null;
  if (ctx) return create2DReader(ctx, width, height);
  throw new Error('createCanvasFrameReader: canvas has no readable context');
}
