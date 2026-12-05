/**
 * ADR-957 §3.19 — the waveform of a decoded track as a PEAK PYRAMID (BBC audiowaveform's model): min/max per
 * `PEAK_BASE_SAMPLES` samples at the base, every next level halving the resolution. A lane picks the level that
 * matches its pixel density, so drawing costs a few reads per column whatever the zoom.
 *
 * 🔑 Built from the SAME `AudioBuffer` the mix plays (`loadTimelineAudio`, resampled to `AUDIO_ENCODING.sampleRate`):
 *   no precomputed peak file to drift from the distributed bytes, no second fetch — what is seen is what is heard.
 * 🔑 Pure arithmetic on `Float32Array`s (no Web Audio) ⇒ tested without a browser; one pass per buffer (`peakPyramidOf`
 *   memoises by the buffer object).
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

function baseLevel(channels: readonly Float32Array[], length: number): PeakLevel {
  const count = Math.ceil(length / PEAK_BASE_SAMPLES);
  const min = new Float32Array(count);
  const max = new Float32Array(count);
  for (let peak = 0; peak < count; peak++) {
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
    min[peak] = lo;
    max[peak] = hi;
  }
  return { samplesPerPeak: PEAK_BASE_SAMPLES, min, max };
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

/** The whole pyramid of a track. Channels shorter than `length` are not expected (an `AudioBuffer` never has them). */
export function buildPeakPyramid(channels: readonly Float32Array[], sampleRate: number, length: number): PeakPyramid {
  const levels: PeakLevel[] = [baseLevel(channels, length)];
  while (levels[levels.length - 1].min.length > 1) levels.push(halve(levels[levels.length - 1]));
  return { sampleRate, length, levels };
}

const pyramids = new WeakMap<PeakSource, PeakPyramid>();

/** The pyramid of a decoded buffer, built once per buffer object (dropping the buffer drops it). */
export function peakPyramidOf(buffer: PeakSource): PeakPyramid {
  const known = pyramids.get(buffer);
  if (known) return known;
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
  const pyramid = buildPeakPyramid(channels, buffer.sampleRate, buffer.length);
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
