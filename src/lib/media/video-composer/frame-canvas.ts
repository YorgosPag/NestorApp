/**
 * ADR-957 Φ2 · §3.21 — the canvases the composer paints on: the frame canvas (export, scaled preview, poster) and
 * ONE reusable scratch canvas for compositing a whole scene with opacity (scene transitions).
 *
 * Its own module so the renderer can ask for a scratch without importing the export pipeline (which imports the
 * renderer).
 *
 * @module lib/media/video-composer/frame-canvas
 */

import type { VideoFrameCanvas } from '@/lib/media/video-encoding';
import { TimelineCompositionError } from './timeline-errors';
import type { TimelineCanvasContext } from './timeline-types';

export interface FrameCanvas {
  readonly canvas: VideoFrameCanvas;
  readonly ctx: TimelineCanvasContext;
}

/** The off-screen (or DOM) canvas a timeline is painted on at the profile size. */
export function createFrameCanvas(width: number, height: number): FrameCanvas {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (ctx) return { canvas, ctx };
  }
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) return { canvas, ctx };
  }
  throw new TimelineCompositionError('canvas-unavailable');
}

type ScratchCanvas = (width: number, height: number) => FrameCanvas;

/** A canvas created once and reused while the size holds (no allocation per frame), handed out cleared. */
function reusableScratch(): ScratchCanvas {
  let scratch: FrameCanvas | null = null;
  return (width, height) => {
    if (!scratch || scratch.canvas.width !== width || scratch.canvas.height !== height) {
      scratch = createFrameCanvas(width, height);
    }
    scratch.ctx.setTransform(1, 0, 0, 1, 0, 0);
    scratch.ctx.globalAlpha = 1;
    scratch.ctx.clearRect(0, 0, width, height);
    return scratch;
  };
}

const sceneScratch = reusableScratch();
const backdropScratch = reusableScratch();

/**
 * The ONE scratch canvas at `width × height`, cleared: created once and reused while the size holds (no
 * allocation per frame). Painting is synchronous ⇒ one scratch is never used by two frames at once.
 */
export function sceneScratchCanvas(width: number, height: number): FrameCanvas {
  return sceneScratch(width, height);
}

/**
 * ADR-957 §3.25 — the small canvas the blurred fill of `fit: 'adaptive'` is shrunk into. A SEPARATE instance: the
 * fill is painted while the scene itself may be on `sceneScratchCanvas` (transitions), which it must never clear.
 */
export function backdropScratchCanvas(width: number, height: number): FrameCanvas {
  return backdropScratch(width, height);
}
