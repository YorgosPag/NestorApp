/**
 * ADR-957 §3.19 — true-peak limiter with look-ahead (pure math, no library, N.5). Offline: it sees the whole mix,
 * so the "look-ahead" costs no latency and the picture stays in sync (no delay line, no time shift).
 *
 * Gain computer, stereo-linked (ONE gain for every channel, so the stereo image never shifts):
 * 1. `truePeakEnvelope` — the SAME 4× interpolator as the measurement (`loudness.ts`), never a second one.
 * 2. Required gain per sample = ceiling / peak where the peak is over the ceiling, else 1.
 * 3. Hold = sliding minimum over [n − look-ahead − support, n + support] (monotonic deque, O(n)).
 * 4. Attack = box average of the hold over the next look-ahead ⇒ the reduction ramps down BEFORE the peak, so no
 *    instant gain step (= no click, no distortion). Every value averaged is ≤ the gain the peak needs.
 * 5. Release = one-pole rise, `releaseSec` time constant; it only ever lags UPWARDS, so it can only reduce more.
 * 6. The gain computer aims `AIM_MARGIN` under the ceiling (−0.0001 dB, inaudible) so float32 rounding of the scaled
 *    samples cannot land on the wrong side. Belt-and-suspenders: the output is measured with the same envelope; a
 *    residue still over the ceiling (the gain is not constant across the interpolator's support) is removed with one
 *    static trim. The result NEVER exceeds the ceiling.
 *
 * Under the ceiling ⇒ the input channels are returned as they are: bit-identical, zero cost.
 *
 * @module lib/media/video-composer/audio/true-peak-limiter
 */

import { TRUE_PEAK_SUPPORT_SAMPLES, truePeakEnvelope, type PcmAudio } from './loudness';
import { scaleChannels } from './pcm-gain';

export interface TruePeakLimiterParams {
  readonly ceilingDbtp: number;
  readonly lookaheadSec: number;
  readonly releaseSec: number;
}

export interface LimitedAudio {
  readonly channels: readonly Float32Array[];
  /** Deepest gain reduction applied, dB (≥ 0). `0` ⇒ the input was returned untouched. */
  readonly maxReductionDb: number;
  /** True peak of the OUTPUT, dBTP (≤ the ceiling). `-Infinity` ⇒ digital silence. */
  readonly truePeakDbtp: number;
}

/** Linear factor under the ceiling the gain computer aims at (−0.0001 dB). */
const AIM_MARGIN = 1 - 1e-5;

function linearToDb(value: number): number {
  return value > 0 ? 20 * Math.log10(value) : Number.NEGATIVE_INFINITY;
}

function maxOf(values: Float32Array): number {
  let max = 0;
  for (let i = 0; i < values.length; i++) if (values[i] > max) max = values[i];
  return max;
}

function requiredGain(envelope: Float32Array, ceiling: number): Float32Array {
  const gain = new Float32Array(envelope.length);
  for (let i = 0; i < envelope.length; i++) gain[i] = envelope[i] > ceiling ? ceiling / envelope[i] : 1;
  return gain;
}

/** Minimum of `values` over the window [n − back, n + ahead] for every n — monotonic deque, O(n). */
function slidingMin(values: Float32Array, back: number, ahead: number): Float32Array {
  const out = new Float32Array(values.length);
  const deque = new Int32Array(values.length);
  let head = 0;
  let tail = 0;
  let next = 0;
  for (let n = 0; n < values.length; n++) {
    const last = Math.min(values.length - 1, n + ahead);
    for (; next <= last; next++) {
      while (tail > head && values[deque[tail - 1]] >= values[next]) tail--;
      deque[tail++] = next;
    }
    while (deque[head] < n - back) head++;
    out[n] = values[deque[head]];
  }
  return out;
}

/** Mean of `values` over [n, n + span] (clipped at the end) — the attack ramp. */
function forwardBoxAverage(values: Float32Array, span: number): Float32Array {
  const prefix = new Float64Array(values.length + 1);
  for (let i = 0; i < values.length; i++) prefix[i + 1] = prefix[i] + values[i];
  const out = new Float32Array(values.length);
  for (let n = 0; n < values.length; n++) {
    const end = Math.min(values.length, n + span + 1);
    out[n] = (prefix[end] - prefix[n]) / (end - n);
  }
  return out;
}

/** One-pole release: follows any drop at once, rises with time constant `releaseSamples`. */
function applyRelease(gain: Float32Array, releaseSamples: number): Float32Array {
  const coef = releaseSamples > 0 ? 1 - Math.exp(-1 / releaseSamples) : 1;
  const out = new Float32Array(gain.length);
  let previous = 1;
  for (let n = 0; n < gain.length; n++) {
    previous = gain[n] < previous ? gain[n] : previous + (gain[n] - previous) * coef;
    out[n] = previous;
  }
  return out;
}

/** The gain curve that keeps every true peak under `ceiling`. */
function limiterGainCurve(envelope: Float32Array, ceiling: number, lookahead: number, release: number): Float32Array {
  const support = TRUE_PEAK_SUPPORT_SAMPLES;
  const hold = slidingMin(requiredGain(envelope, ceiling), lookahead + support, support);
  return applyRelease(forwardBoxAverage(hold, lookahead), release);
}

function minOf(values: Float32Array): number {
  let min = 1;
  for (let i = 0; i < values.length; i++) if (values[i] < min) min = values[i];
  return min;
}

/** Limits `audio` so its true peak never exceeds `params.ceilingDbtp`. Pure: the input is never written. */
export function limitTruePeak(audio: PcmAudio, params: TruePeakLimiterParams): LimitedAudio {
  const ceiling = 10 ** (params.ceilingDbtp / 20);
  const envelope = truePeakEnvelope(audio);
  const inputPeak = maxOf(envelope);
  if (inputPeak <= ceiling) {
    return { channels: audio.channels, maxReductionDb: 0, truePeakDbtp: linearToDb(inputPeak) };
  }
  const lookahead = Math.max(0, Math.round(params.lookaheadSec * audio.sampleRate));
  const release = params.releaseSec * audio.sampleRate;
  const curve = limiterGainCurve(envelope, ceiling * AIM_MARGIN, lookahead, release);
  let channels = scaleChannels(audio.channels, (n) => curve[n]);
  let outputPeak = maxOf(truePeakEnvelope({ sampleRate: audio.sampleRate, channels }));
  let trim = 1;
  if (outputPeak > ceiling) {
    trim = ceiling / outputPeak;
    channels = scaleChannels(channels, trim);
    outputPeak = ceiling;
  }
  return { channels, maxReductionDb: -linearToDb(minOf(curve) * trim), truePeakDbtp: linearToDb(outputPeak) };
}
