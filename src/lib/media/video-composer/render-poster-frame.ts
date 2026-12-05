/**
 * ADR-957 §3.16 — the cover of a TIMELINE: one frame, painted by THE renderer, as the same image the uploaded-video
 * cover is (`video-poster-frame`: WebP, its quality, its size ceiling).
 *
 * - **One painter** (Δ20α): `renderTimelineFrame` on a `createFrameCanvas` — the cover is the exact frame the MP4
 *   will contain, not a screenshot of the preview canvas (whose CSS size is irrelevant).
 * - **Scoring** paints a small sample (`COVER_SCORE_EDGE`) and measures it with the shared metrics: darkness
 *   (`isDarkFrame`, the rule of the uploaded-video cover) and sharpness (`laplacianVariance`).
 * - **`sampleTimelineFrame`** is that one offscreen painter, exported: any check that needs the PIXELS of a frame
 *   (the cover score here, the text contrast of the preflight — ADR-957 §3.18) asks it, so none keeps a canvas of its own.
 *
 * @module lib/media/video-composer/render-poster-frame
 */

import { laplacianVariance, lumaPlane } from '@/lib/media/image-quality-metrics';
import type { VideoFrameCanvas } from '@/lib/media/video-encoding';
import { isDarkFrame, posterFrameSize, VIDEO_POSTER_MIME, VIDEO_POSTER_QUALITY } from '@/lib/media/video-poster-frame';

import { createFrameCanvas } from './compose-timeline-video';
import { renderTimelineFrame } from './render-timeline-frame';
import { TimelineCompositionError } from './timeline-errors';
import { frameTimeSec, timelineGeometry } from './timeline-timing';
import type { TimelineAssets, VideoTimeline } from './timeline-types';

/** Long edge of the scoring sample: enough texture for a sharpness ranking, a few ms per frame. */
const COVER_SCORE_EDGE = 256;

interface CoverFrameScore {
  readonly dark: boolean;
  readonly sharpness: number;
}

/** The pixels of one frame: `width × height`, RGBA 8-bit. */
export interface TimelineFrameSample {
  readonly rgba: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
}

function paintFrame(timeline: VideoTimeline, frame: number, assets: TimelineAssets, maxEdge?: number) {
  const geometry = timelineGeometry(timeline);
  const size = posterFrameSize(geometry.width, geometry.height, maxEdge);
  const { canvas, ctx } = createFrameCanvas(size.width, size.height);
  renderTimelineFrame(ctx, timeline, frameTimeSec(timeline, frame), size, assets);
  return { canvas, ctx, size };
}

function canvasToBlob(canvas: VideoFrameCanvas): Promise<Blob> {
  // `'convertToBlob' in`, not `instanceof HTMLCanvasElement`: the latter throws where there is no DOM (a worker).
  if ('convertToBlob' in canvas) {
    return canvas.convertToBlob({ type: VIDEO_POSTER_MIME, quality: VIDEO_POSTER_QUALITY });
  }
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new TimelineCompositionError('canvas-unavailable'))),
      VIDEO_POSTER_MIME,
      VIDEO_POSTER_QUALITY,
    );
  });
}

/** `frame` painted by THE renderer offscreen, its long edge at most `maxEdge` (`posterFrameSize`), as pixels. */
export function sampleTimelineFrame(
  timeline: VideoTimeline,
  frame: number,
  assets: TimelineAssets,
  maxEdge: number,
): TimelineFrameSample {
  const { ctx, size } = paintFrame(timeline, frame, assets, maxEdge);
  return { rgba: ctx.getImageData(0, 0, size.width, size.height).data, width: size.width, height: size.height };
}

/** Darkness + sharpness of `frame`, measured on a small sample painted by the renderer. */
export function scoreCoverFrame(timeline: VideoTimeline, frame: number, assets: TimelineAssets): CoverFrameScore {
  const { rgba, width, height } = sampleTimelineFrame(timeline, frame, assets, COVER_SCORE_EDGE);
  return { dark: isDarkFrame(rgba), sharpness: laplacianVariance(lumaPlane(rgba, width, height), width, height) };
}

/**
 * `frame` as a WebP cover. `maxEdge` absent ⇒ the full cover (the uploaded-video ceiling); a smaller value ⇒ a
 * thumbnail for the picker.
 */
export function renderCoverFrame(
  timeline: VideoTimeline,
  frame: number,
  assets: TimelineAssets,
  maxEdge?: number,
): Promise<Blob> {
  return canvasToBlob(paintFrame(timeline, frame, assets, maxEdge).canvas);
}
