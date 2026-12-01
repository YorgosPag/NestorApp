/**
 * ADR-957 §3 / Μ1 / Μ6 — the shared MP4 encoder (Mediabunny 1.66.5, MPL-2.0).
 *
 * Frame loop over a caller-painted canvas → H.264/VP9 → MP4 (`moov` in front, `fastStart: 'in-memory'`).
 * Knows nothing about 3D, scenes or timelines: the caller's `renderFrame(i)` paints frame `i`.
 *
 * Contract (kept from the original 3D exporter, ADR-366 C.1.c):
 *  - one key frame per `VIDEO_ENCODING.keyFrameIntervalSec`;
 *  - `onProgress(i + 1, total)` after every encoded frame;
 *  - `signal` aborts between frames with `DOMException('Render cancelled', 'AbortError')`; the
 *    encoder and its resources are released (`output.cancel()`), no partial file is returned.
 *
 * Backpressure: `CanvasSource.add` resolves only when the encoder/muxer can take more, so the queue
 * cannot grow without bound (the old loop relied on a rAF yield alone).
 *
 * ⚠️ ADR-957 §4.1 term 3: `mediabunny` is imported ONLY inside `src/lib/media/video-encoding/`.
 */

import { BufferTarget, CanvasSource, Mp4OutputFormat, Output } from 'mediabunny';
import { VIDEO_ENCODING } from '@/config/media-constants';
import { assertWebCodecsAvailable, bitrateQuality } from './video-codec-detection';
import type { EncodeCanvasVideoOptions } from './video-encoding-types';

const MP4_MIME = 'video/mp4';

type Mp4BufferOutput = Output<Mp4OutputFormat, BufferTarget>;

function validateOptions(opts: EncodeCanvasVideoOptions): number {
  if (!Number.isInteger(opts.frameCount) || opts.frameCount <= 0) {
    throw new RangeError('encodeCanvasVideo: frameCount must be a positive integer');
  }
  if (!Number.isFinite(opts.fps) || opts.fps <= 0) {
    throw new RangeError('encodeCanvasVideo: fps must be a positive number');
  }
  const start = Math.max(0, opts.startFrameIndex ?? 0);
  if (start >= opts.frameCount) {
    throw new RangeError('encodeCanvasVideo: startFrameIndex is past the last frame');
  }
  return start;
}

function createMp4Output(opts: EncodeCanvasVideoOptions): { output: Mp4BufferOutput; source: CanvasSource } {
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
    target: new BufferTarget(),
  });
  const source = new CanvasSource(opts.canvas, {
    codec: opts.codec,
    quality: bitrateQuality(opts.bitrate),
    keyFrameInterval: VIDEO_ENCODING.keyFrameIntervalSec,
  });
  output.addVideoTrack(source, { frameRate: opts.fps });
  return { output, source };
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) {
    throw new DOMException('Render cancelled', 'AbortError');
  }
}

function defaultYield(): Promise<void> {
  if (typeof requestAnimationFrame === 'undefined') {
    return new Promise((resolve) => setTimeout(resolve, 0));
  }
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

async function encodeFrames(opts: EncodeCanvasVideoOptions, source: CanvasSource, start: number): Promise<void> {
  const frameDuration = 1 / opts.fps;
  const yieldBetweenFrames = opts.yieldBetweenFrames ?? defaultYield;
  for (let i = start; i < opts.frameCount; i++) {
    throwIfAborted(opts.signal);
    await opts.renderFrame(i);
    await source.add(i * frameDuration, frameDuration);
    opts.onProgress?.(i + 1, opts.frameCount);
    await yieldBetweenFrames();
  }
  throwIfAborted(opts.signal);
}

async function cancelQuietly(output: Mp4BufferOutput): Promise<void> {
  try {
    await output.cancel();
  } catch {
    // Releasing resources after a failure must never mask the original error.
  }
}

/** Encode `frameCount` frames painted by `renderFrame` onto `canvas` into an MP4 Blob. */
export async function encodeCanvasVideo(opts: EncodeCanvasVideoOptions): Promise<Blob> {
  assertWebCodecsAvailable();
  const start = validateOptions(opts);
  const { output, source } = createMp4Output(opts);
  try {
    await output.start();
    await encodeFrames(opts, source, start);
    await output.finalize();
  } catch (err) {
    await cancelQuietly(output);
    throw err;
  }
  const buffer = output.target.buffer;
  if (buffer === null) {
    throw new Error('encodeCanvasVideo: output finalized without a buffer');
  }
  return new Blob([buffer], { type: MP4_MIME });
}
