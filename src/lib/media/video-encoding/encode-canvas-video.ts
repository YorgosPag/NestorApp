/**
 * ADR-957 §3 / Μ1 / Μ6 — the shared MP4 encoder (Mediabunny 1.66.5, MPL-2.0).
 *
 * Frame loop over a caller-painted canvas → H.264/VP9 → MP4 (`moov` in front, `fastStart: 'in-memory'`).
 * Knows nothing about 3D, scenes or timelines: the caller's `renderFrame(i)` paints frame `i`.
 * Optional audio (ADR-957 §3.19): a finished `AudioBuffer`, fed in 1-second chunks just ahead of each frame
 * (`audio-track.ts`) so the muxer interleaves the two tracks instead of queueing the whole mix.
 *
 * Contract (kept from the original 3D exporter, ADR-366 C.1.c):
 *  - key frames from ONE plan (`key-frame-plan.ts`, ADR-957 §3.13): the first frame, every `requiredKeyFrames`
 *    entry (scene cuts) and never a gap above `VIDEO_ENCODING.keyFrameIntervalSec`. EVERY frame carries an explicit
 *    decision — Mediabunny's own fixed-grid interval logic is bypassed on purpose (see the plan's header);
 *  - `onProgress(i + 1, total)` after every encoded frame;
 *  - `signal` aborts IMMEDIATELY, even mid-step, with `DOMException('Render cancelled', 'AbortError')`;
 *    the encoder and its resources are released (`output.cancel()`), no partial file is returned.
 *
 * Robustness (ADR-957 §3.1–§3.3, measured on a weak GPU):
 *  - frames are read back to CPU memory (`canvas-frame-readback.ts`) — a GPU-backed `VideoFrame`
 *    froze the encoder with no error and killed WebGL;
 *  - every step (start · add · finalize) runs under a watchdog (`encoder-step-guard.ts`): a stall
 *    becomes `VideoEncodingError('encoder-stalled')` instead of a promise that never settles;
 *  - any other failure is surfaced as `VideoEncodingError('encoder-failed')` (raw message in `cause`).
 *
 * Backpressure: `VideoSampleSource.add` resolves only when the encoder/muxer can take more.
 *
 * ⚠️ ADR-957 §4.1 term 3: `mediabunny` is imported ONLY inside `src/lib/media/video-encoding/`.
 */

import { BufferTarget, Mp4OutputFormat, Output, VideoSample, VideoSampleSource } from 'mediabunny';
import { VIDEO_ENCODING } from '@/config/media-constants';
import { withTimeout } from '@/lib/async-utils';
import { createAudioBufferSource, createAudioFeeder, type AudioFeeder } from './audio-track';
import { createCanvasFrameReader, type CanvasFrameReader } from './canvas-frame-readback';
import { guardEncoderStep, renderCancelledError } from './encoder-step-guard';
import { planKeyFrames } from './key-frame-plan';
import { assertWebCodecsAvailable, bitrateQuality } from './video-codec-detection';
import { VideoEncodingError } from './video-encoding-errors';
import type { EncodeCanvasVideoOptions } from './video-encoding-types';

const MP4_MIME = 'video/mp4';

type Mp4BufferOutput = Output<Mp4OutputFormat, BufferTarget>;

interface EncodeSession {
  readonly output: Mp4BufferOutput;
  readonly source: VideoSampleSource;
  readonly reader: CanvasFrameReader;
  readonly guard: <T>(step: Promise<T>) => Promise<T>;
  /** Frame indices encoded as key frames — every other frame is explicitly a delta frame. */
  readonly keyFrames: ReadonlySet<number>;
  /** ADR-957 §3.19 — the interleaved audio feeder; absent ⇒ no audio track. */
  readonly audio?: AudioFeeder;
}

function validateOptions(opts: EncodeCanvasVideoOptions): number {
  if (!Number.isInteger(opts.frameCount) || opts.frameCount <= 0) {
    throw new RangeError('encodeCanvasVideo: frameCount must be a positive integer');
  }
  if (!Number.isFinite(opts.fps) || opts.fps <= 0) {
    throw new RangeError('encodeCanvasVideo: fps must be a positive number');
  }
  if (opts.keyFrameIntervalSec !== undefined && !(opts.keyFrameIntervalSec > 0)) {
    throw new RangeError('encodeCanvasVideo: keyFrameIntervalSec must be a positive number');
  }
  const start = Math.max(0, opts.startFrameIndex ?? 0);
  if (start >= opts.frameCount) {
    throw new RangeError('encodeCanvasVideo: startFrameIndex is past the last frame');
  }
  return start;
}

type StepGuard = <T>(step: Promise<T>) => Promise<T>;

/** Adds the audio track (before `output.start()`, as Mediabunny requires) starting at the first encoded frame. */
function attachAudio(output: Mp4BufferOutput, opts: EncodeCanvasVideoOptions, start: number, guard: StepGuard): AudioFeeder | undefined {
  if (!opts.audio) return undefined;
  const startSec = start / opts.fps;
  const source = createAudioBufferSource(opts.audio, startSec);
  output.addAudioTrack(source);
  return createAudioFeeder(source, opts.audio, startSec, guard);
}

function createSession(opts: EncodeCanvasVideoOptions, start: number): EncodeSession {
  const intervalSec = opts.keyFrameIntervalSec ?? VIDEO_ENCODING.keyFrameIntervalSec;
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
    target: new BufferTarget(),
  });
  const source = new VideoSampleSource({
    codec: opts.codec,
    quality: bitrateQuality(opts.bitrate),
    // Ignored at encode time (every frame carries an explicit decision); kept equal to the plan for clarity.
    keyFrameInterval: intervalSec,
    hardwareAcceleration: VIDEO_ENCODING.hardwareAcceleration,
  });
  output.addVideoTrack(source, { frameRate: opts.fps });
  const stallMs = opts.stallTimeoutMs ?? VIDEO_ENCODING.stallTimeoutMs;
  const guard: StepGuard = (step) => guardEncoderStep(step, { signal: opts.signal, stallMs });
  return {
    output,
    source,
    reader: createCanvasFrameReader(opts.canvas),
    guard,
    audio: attachAudio(output, opts, start, guard),
    keyFrames: new Set(
      planKeyFrames({
        frameCount: opts.frameCount,
        fps: opts.fps,
        intervalSec,
        startFrameIndex: start,
        requiredKeyFrames: opts.requiredKeyFrames,
      }),
    ),
  };
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw renderCancelledError();
}

function defaultYield(): Promise<void> {
  if (typeof requestAnimationFrame === 'undefined') {
    return new Promise((resolve) => setTimeout(resolve, 0));
  }
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

async function addFrame(session: EncodeSession, frameIndex: number, timestamp: number, duration: number): Promise<void> {
  const { reader } = session;
  const sample = new VideoSample(reader.read(), {
    format: 'RGBA',
    codedWidth: reader.width,
    codedHeight: reader.height,
    timestamp,
    duration,
  });
  try {
    await session.guard(session.source.add(sample, { keyFrame: session.keyFrames.has(frameIndex) }));
  } finally {
    sample.close();
  }
}

async function encodeFrames(opts: EncodeCanvasVideoOptions, session: EncodeSession, start: number): Promise<void> {
  const frameDuration = 1 / opts.fps;
  const yieldBetweenFrames = opts.yieldBetweenFrames ?? defaultYield;
  for (let i = start; i < opts.frameCount; i++) {
    throwIfAborted(opts.signal);
    await opts.renderFrame(i);
    // Audio up to the END of this frame first, so the muxer always has both tracks to interleave.
    await session.audio?.feedUntil((i + 1) * frameDuration);
    await addFrame(session, i, i * frameDuration, frameDuration);
    opts.onProgress?.(i + 1, opts.frameCount);
    await yieldBetweenFrames();
  }
  throwIfAborted(opts.signal);
  await session.audio?.feedRest();
}

async function cancelQuietly(output: Mp4BufferOutput): Promise<void> {
  try {
    // A stalled encoder may never acknowledge the cancel — the caller must not hang on it.
    await withTimeout(output.cancel(), VIDEO_ENCODING.cancelTimeoutMs);
  } catch {
    // Releasing resources after a failure must never mask the original error.
  }
}

/** Cancellation and typed failures pass through; anything else is an opaque encoder failure. */
function toEncodingFailure(err: unknown): unknown {
  if (err instanceof VideoEncodingError) return err;
  if (err instanceof DOMException && err.name === 'AbortError') return err;
  return new VideoEncodingError('encoder-failed', { cause: err });
}

/** Encode `frameCount` frames painted by `renderFrame` onto `canvas` into an MP4 Blob. */
export async function encodeCanvasVideo(opts: EncodeCanvasVideoOptions): Promise<Blob> {
  assertWebCodecsAvailable();
  const start = validateOptions(opts);
  const session = createSession(opts, start);
  try {
    await session.guard(session.output.start());
    await encodeFrames(opts, session, start);
    await session.guard(session.output.finalize());
  } catch (err) {
    await cancelQuietly(session.output);
    throw toEncodingFailure(err);
  }
  const buffer = session.output.target.buffer;
  if (buffer === null) {
    throw new VideoEncodingError('encoder-failed', { cause: new Error('output finalized without a buffer') });
  }
  return new Blob([buffer], { type: MP4_MIME });
}
