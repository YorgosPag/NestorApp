/**
 * The arithmetic of the music lane's waveform (ADR-957 §3.19, Σ3 step 3) — every number the SVG draws, outside React.
 *
 * Coordinates are those of `viewBox="0 0 columns 2"` with `preserveAspectRatio="none"`: one unit per column across,
 * the centre line at y = 1, full scale at y = 0 (top) and y = 2 (bottom). The box stretches the drawing to the clip,
 * so nothing here knows a pixel.
 *
 * «What is heard» is read from the mix plan, never recomputed: the clip's own envelope (level × fades) times the
 * music bus (ducking), both on the VIDEO clock — the same two curves `renderAudioMix` applies.
 */

import type { ClipPeaks } from './audio-peaks';
import { gainAt, type GainPoint, type ScheduledAudioSource } from './audio-mix-plan';

/** A part of a clip as fractions 0..1 of its width — the shape a lane places a child with. */
export interface ClipFraction {
  readonly start: number;
  readonly width: number;
}

/** Interval on the video clock, seconds. */
export interface TimeInterval {
  readonly start: number;
  readonly end: number;
}

/** Decimals kept in path coordinates: 1/1000 of a column or of half the height — invisible, and a short string. */
const PATH_DECIMALS = 3;

function coordinate(value: number): string {
  return Number(value.toFixed(PATH_DECIMALS)).toString();
}

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/**
 * The heard gain at the centre of each of `columns` equal slices of a placed clip: its own envelope × the music
 * bus. Clamped to [0, 1] for drawing — a level above 0 dB is still full scale on screen.
 */
export function columnGains(
  source: Pick<ScheduledAudioSource, 'whenSec' | 'durationSec' | 'envelope'>,
  bus: readonly GainPoint[],
  columns: number,
): Float32Array {
  const count = Math.max(0, Math.floor(columns));
  const gains = new Float32Array(count);
  if (count === 0 || !(source.durationSec > 0)) return gains;
  const step = source.durationSec / count;
  for (let column = 0; column < count; column++) {
    const timeSec = source.whenSec + (column + 0.5) * step;
    gains[column] = clampUnit(gainAt(source.envelope, timeSec) * gainAt(bus, timeSec));
  }
  return gains;
}

/**
 * One closed outline of the waveform: the top edge (max × gain) left to right, then the bottom edge (min × gain)
 * right to left. One point per column centre ⇒ 2 × columns points, one `<path>`. Silence is a flat line on y = 1.
 */
export function waveformPath(peaks: ClipPeaks, gains: Float32Array): string {
  const count = Math.min(peaks.max.length, peaks.min.length, gains.length);
  if (count === 0) return '';
  const top: string[] = [];
  const bottom: string[] = [];
  for (let column = 0; column < count; column++) {
    const x = coordinate(column + 0.5);
    const gain = gains[column];
    top.push(`${x} ${coordinate(1 - clampUnit(peaks.max[column]) * gain)}`);
    bottom.push(`${x} ${coordinate(1 + clampUnit(-peaks.min[column]) * gain)}`);
  }
  bottom.reverse();
  return `M${top.join('L')}L${bottom.join('L')}Z`;
}

/** The heard level as a line over the clip (Final Cut's volume line): full gain at y = 0, silence at y = 2. */
export function heardLine(gains: Float32Array): string {
  const points: string[] = [];
  for (let column = 0; column < gains.length; column++) {
    points.push(`${coordinate(column + 0.5)},${coordinate(2 - 2 * clampUnit(gains[column]))}`);
  }
  return points.join(' ');
}

/** The parts of a placed clip under the voice (ducking windows), as fractions of the clip. */
export function duckShades(
  intervals: readonly TimeInterval[],
  source: Pick<ScheduledAudioSource, 'whenSec' | 'durationSec'>,
): readonly ClipFraction[] {
  if (!(source.durationSec > 0)) return [];
  const clipEnd = source.whenSec + source.durationSec;
  const shades: ClipFraction[] = [];
  for (const interval of intervals) {
    const start = Math.max(interval.start, source.whenSec);
    const end = Math.min(interval.end, clipEnd);
    if (end <= start) continue;
    shades.push({ start: (start - source.whenSec) / source.durationSec, width: (end - start) / source.durationSec });
  }
  return shades;
}

/**
 * Where a looping clip wraps to the start of its source, as fractions of the clip: every point where
 * `offsetSec + t` is a whole number of source lengths, strictly inside the clip. A clip that does not loop has none.
 */
export function loopSeams(
  span: Pick<ScheduledAudioSource, 'offsetSec' | 'durationSec' | 'loop'>,
  sourceDurationSec: number,
): readonly number[] {
  if (!span.loop || !(sourceDurationSec > 0) || !(span.durationSec > 0)) return [];
  const seams: number[] = [];
  const first = Math.floor(span.offsetSec / sourceDurationSec) + 1;
  for (let k = first; k * sourceDurationSec - span.offsetSec < span.durationSec; k++) {
    seams.push((k * sourceDurationSec - span.offsetSec) / span.durationSec);
  }
  return seams;
}
