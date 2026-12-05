/**
 * ADR-957 §3.19 — the waveform of a decoded track as a PEAK PYRAMID (BBC audiowaveform's model): min/max per
 * `PEAK_BASE_SAMPLES` samples at the base, every next level halving the resolution. A lane picks the level that
 * matches its pixel density, so drawing costs a few reads per column whatever the zoom.
 *
 * 🔑 Built from the SAME `AudioBuffer` the mix plays (`loadTimelineAudio`, resampled to `AUDIO_ENCODING.sampleRate`):
 *   no precomputed peak file to drift from the distributed bytes, no second fetch — what is seen is what is heard.
 * 🔑 Pure arithmetic on `Float32Array`s (no Web Audio) ⇒ tested without a browser; one pass per buffer (`peakPyramidOf`
 *   memoises by the buffer object).
 * 🔑 The editor builds it SLICED (`peakPyramidOfAsync`, yield past a 16 ms deadline) so a long track never blocks
 *   the playing preview; the sync and sliced builds share THE one sample loop (`fillBaseRange`) and THE one memo.
 *
 * @module lib/media/video-composer/audio/audio-peaks
 */

/** Samples per peak at the base level — audiowaveform's default zoom (`-z 256`, ≈ 187.5 peaks per second at 48 kHz). */
export const PEAK_BASE_SAMPLES = 256;

/** min/max of every block of `samplesPerPeak` samples, across all channels. */
export interface PeakLevel {
  readonly samplesPerPeak: number;
  readonly min: Float32Array;
  readonly max: Float32Array;
}

export interface PeakPyramid {
  readonly sampleRate: number;
  /** Length of the source, in samples. */
  readonly length: number;
  /** Finest first; each level halves the previous one; the last holds one peak. */
  readonly levels: readonly PeakLevel[];
}

/** min/max per column of a drawn clip, in [-1, 1]. */
export interface ClipPeaks {
  readonly min: Float32Array;
  readonly max: Float32Array;
}

/** The part of a source a clip plays (the `PlacedSpan` of the mix plan + whether it repeats). */
export interface PeakSpan {
  readonly offsetSec: number;
  readonly durationSec: number;
  readonly loop: boolean;
}

/** What `peakPyramidOf` reads of an `AudioBuffer` — a structural type, so a test needs no Web Audio. */
export type PeakSource = Pick<AudioBuffer, 'numberOfChannels' | 'sampleRate' | 'length' | 'getChannelData'>;

/** An empty base level of a source of `length` samples, to be filled by `fillBaseRange`. */
function emptyBaseLevel(length: number): PeakLevel {
  const count = Math.ceil(length / PEAK_BASE_SAMPLES);
  return { samplesPerPeak: PEAK_BASE_SAMPLES, min: new Float32Array(count), max: new Float32Array(count) };
}

/**
 * Fills base peaks `[fromPeak, toPeak)` — THE one loop over samples, shared by the sync and the sliced build, so
 * the two can never disagree on a value.
 */
function fillBaseRange(channels: readonly Float32Array[], length: number, base: PeakLevel, fromPeak: number, toPeak: number): void {
  for (let peak = fromPeak; peak < toPeak; peak++) {
    const from = peak * PEAK_BASE_SAMPLES;
    const to = Math.min(from + PEAK_BASE_SAMPLES, length);
    let lo = 0;
    let hi = 0;
    for (const data of channels) {
      for (let i = from; i < to; i++) {
        const sample = data[i];
        if (sample < lo) lo = sample;
        else if (sample > hi) hi = sample;
      }
    }
    base.min[peak] = lo;
    base.max[peak] = hi;
  }
}

function halve(level: PeakLevel): PeakLevel {
  const count = Math.ceil(level.min.length / 2);
  const min = new Float32Array(count);
  const max = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const a = 2 * i;
    const b = Math.min(a + 1, level.min.length - 1);
    min[i] = Math.min(level.min[a], level.min[b]);
    max[i] = Math.max(level.max[a], level.max[b]);
  }
  return { samplesPerPeak: level.samplesPerPeak * 2, min, max };
}

/** The coarser levels above a filled base (cheap: ≤ one read per base peak in total). */
function pyramidOver(base: PeakLevel, sampleRate: number, length: number): PeakPyramid {
  const levels: PeakLevel[] = [base];
  while (levels[levels.length - 1].min.length > 1) levels.push(halve(levels[levels.length - 1]));
  return { sampleRate, length, levels };
}

/** The whole pyramid of a track. Channels shorter than `length` are not expected (an `AudioBuffer` never has them). */
export function buildPeakPyramid(channels: readonly Float32Array[], sampleRate: number, length: number): PeakPyramid {
  const base = emptyBaseLevel(length);
  fillBaseRange(channels, length, base, 0, base.min.length);
  return pyramidOver(base, sampleRate, length);
}

/**
 * Longest stretch the sliced build works before yielding (ms). web.dev «Optimize long tasks» yields past a 50 ms
 * deadline; here the editor PLAYS video at the same time, so the budget is one 60 Hz frame — a decode of a long
 * track must not drop frames of the preview.
 */
export const PEAK_YIELD_DEADLINE_MS = 16;

/** Base peaks filled between two deadline checks: 2^16 samples per channel (~1.4 s at 48 kHz). */
const PEAKS_PER_SLICE = 2 ** 16 / PEAK_BASE_SAMPLES;

export interface PeakBuildOptions {
  /** Aborting rejects with the signal's reason (an `AbortError`) at the next slice. */
  readonly signal?: AbortSignal;
  readonly deadlineMs?: number;
  /** Clock and yield, injectable so the slicing is testable without a browser. */
  readonly now?: () => number;
  readonly yieldToMain?: () => Promise<void>;
}

interface YieldingScheduler {
  readonly yield: () => Promise<void>;
}

function isYieldingScheduler(value: unknown): value is YieldingScheduler {
  return typeof value === 'object' && value !== null && typeof Reflect.get(value, 'yield') === 'function';
}

/**
 * web.dev's yield: `scheduler.yield()` where the browser has it (the continuation keeps its priority), otherwise
 * a `setTimeout(0)` macrotask — which still lets input and paint run between slices.
 */
export function yieldToMain(): Promise<void> {
  const scheduler: unknown = Reflect.get(globalThis, 'scheduler');
  if (isYieldingScheduler(scheduler)) return scheduler.yield();
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * The SAME pyramid as `buildPeakPyramid`, built in slices on the main thread that yield whenever a slice ran past
 * the deadline (yield on a deadline, not after every slice — web.dev). Not a worker: the buffer would be copied
 * (~56 MB per channel for a 5-minute track) to save work that slices already keep off the frame budget.
 */
export async function buildPeakPyramidAsync(
  channels: readonly Float32Array[],
  sampleRate: number,
  length: number,
  options: PeakBuildOptions = {},
): Promise<PeakPyramid> {
  const { signal, deadlineMs = PEAK_YIELD_DEADLINE_MS, now = () => performance.now(), yieldToMain: yieldFn = yieldToMain } = options;
  const base = emptyBaseLevel(length);
  let lastYield = now();
  for (let from = 0; from < base.min.length; from += PEAKS_PER_SLICE) {
    signal?.throwIfAborted();
    fillBaseRange(channels, length, base, from, Math.min(from + PEAKS_PER_SLICE, base.min.length));
    if (now() - lastYield > deadlineMs) {
      await yieldFn();
      lastYield = now();
    }
  }
  signal?.throwIfAborted();
  return pyramidOver(base, sampleRate, length);
}

const pyramids = new WeakMap<PeakSource, PeakPyramid>();

const channelsOf = (buffer: PeakSource): Float32Array[] =>
  Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));

/** The pyramid of a buffer if it was already built (by either path), without building it. */
export function knownPeakPyramid(buffer: PeakSource): PeakPyramid | undefined {
  return pyramids.get(buffer);
}

/** The pyramid of a decoded buffer, built once per buffer object (dropping the buffer drops it). */
export function peakPyramidOf(buffer: PeakSource): PeakPyramid {
  const known = pyramids.get(buffer);
  if (known) return known;
  const pyramid = buildPeakPyramid(channelsOf(buffer), buffer.sampleRate, buffer.length);
  pyramids.set(buffer, pyramid);
  return pyramid;
}

/**
 * `peakPyramidOf` without a long task: sliced (`buildPeakPyramidAsync`) and memoised in the SAME map, so a buffer
 * built by either path is never built again. An aborted build stores nothing.
 */
export async function peakPyramidOfAsync(buffer: PeakSource, options: PeakBuildOptions = {}): Promise<PeakPyramid> {
  const known = pyramids.get(buffer);
  if (known) return known;
  const pyramid = await buildPeakPyramidAsync(channelsOf(buffer), buffer.sampleRate, buffer.length, options);
  const raced = pyramids.get(buffer);
  if (raced) return raced;
  pyramids.set(buffer, pyramid);
  return pyramid;
}

/** The coarsest level still at least as fine as one column (`samplesPerColumn` source samples). */
export function levelFor(pyramid: PeakPyramid, samplesPerColumn: number): PeakLevel {
  let chosen = pyramid.levels[0];
  for (const level of pyramid.levels) {
    if (level.samplesPerPeak > samplesPerColumn) break;
    chosen = level;
  }
  return chosen;
}

/** The source sample a position on the clip reads: wrapped when the clip loops; `-1` past a non-looping source. */
function sourceSample(position: number, length: number, loop: boolean): number {
  if (loop) return ((position % length) + length) % length;
  return position >= 0 && position < length ? position : -1;
}

/** min/max of the source samples `[from, to)` (clip-relative positions, wrapped by `sourceSample`) on one level. */
function columnPeak(level: PeakLevel, from: number, to: number, length: number, loop: boolean): readonly [number, number] {
  let lo = 0;
  let hi = 0;
  const step = level.samplesPerPeak;
  const firstBlock = Math.floor(from / step);
  // One read per peak block the slice touches (the first one even for a slice thinner than a block).
  for (let block = firstBlock; block * step < to || block === firstBlock; block++) {
    const sample = sourceSample(Math.max(from, block * step), length, loop);
    if (sample < 0) break;
    const at = Math.min(Math.floor(sample / step), level.min.length - 1);
    lo = Math.min(lo, level.min[at]);
    hi = Math.max(hi, level.max[at]);
  }
  return [lo, hi];
}

/**
 * min/max for each of `columns` equal slices of a clip, read from the level that matches the column width. A
 * looping clip wraps to the start of its source; past the end of a non-looping source the column is silent (0).
 */
export function peaksForClip(pyramid: PeakPyramid, span: PeakSpan, columns: number): ClipPeaks {
  const count = Math.max(0, Math.floor(columns));
  const min = new Float32Array(count);
  const max = new Float32Array(count);
  if (count === 0 || !(span.durationSec > 0) || pyramid.length === 0) return { min, max };
  const samplesPerColumn = (span.durationSec * pyramid.sampleRate) / count;
  const level = levelFor(pyramid, samplesPerColumn);
  const origin = span.offsetSec * pyramid.sampleRate;
  for (let column = 0; column < count; column++) {
    const from = origin + column * samplesPerColumn;
    const [lo, hi] = columnPeak(level, from, from + samplesPerColumn, pyramid.length, span.loop);
    min[column] = lo;
    max[column] = hi;
  }
  return { min, max };
}
