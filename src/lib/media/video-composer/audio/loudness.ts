/**
 * ADR-957 §3.19 — loudness of a mix, ITU-R BS.1770-4 (pure math, no library, N.5).
 *
 * - **Integrated loudness (LUFS)**: K-weighting (high shelf + high pass, coefficients DERIVED for any sample rate
 *   with the libebur128 formulas, which reproduce the 48 kHz table of the Recommendation) → 400 ms blocks with
 *   75 % overlap → absolute gate −70 LUFS → relative gate −10 LU.
 * - **True peak (dBTP)**: 4× oversampling (Annex 2) with a windowed-sinc interpolator. ⚠️ The Recommendation's own
 *   48-tap table is NOT reproduced; a Hann-windowed sinc of the same length gives a peak estimate within a fraction of
 *   a dB, which is all a WARNING and a −1 dBTP ceiling need.
 *
 * Channels: mono and stereo (weight 1 each). Surround is not produced by the composer.
 *
 * @module lib/media/video-composer/audio/loudness
 */

/** The audio a measurement reads: one Float32Array per channel, equal lengths. */
export interface PcmAudio {
  readonly sampleRate: number;
  readonly channels: readonly Float32Array[];
}

export interface LoudnessMeasurement {
  /** Integrated loudness, LUFS. `-Infinity` ⇒ silence (every block under the absolute gate). */
  readonly integratedLufs: number;
  /** True peak, dBTP. `-Infinity` ⇒ digital silence. */
  readonly truePeakDbtp: number;
}

interface Biquad {
  readonly b0: number;
  readonly b1: number;
  readonly b2: number;
  readonly a1: number;
  readonly a2: number;
}

const ABSOLUTE_GATE_LUFS = -70;
const RELATIVE_GATE_LU = -10;
const BLOCK_SEC = 0.4;
const STEP_SEC = 0.1;
const LOUDNESS_OFFSET = -0.691;
const OVERSAMPLE = 4;
const INTERPOLATOR_TAPS_PER_PHASE = 12;

/** Stage 1 — the head's acoustic effect: high shelf (+4 dB above ~1.7 kHz). */
function highShelf(sampleRate: number): Biquad {
  const f0 = 1681.974450955533;
  const gainDb = 3.999843853973347;
  const q = 0.7071752369554196;
  const k = Math.tan((Math.PI * f0) / sampleRate);
  const vh = 10 ** (gainDb / 20);
  const vb = vh ** 0.4996667741545416;
  const a0 = 1 + k / q + k * k;
  return {
    b0: (vh + (vb * k) / q + k * k) / a0,
    b1: (2 * (k * k - vh)) / a0,
    b2: (vh - (vb * k) / q + k * k) / a0,
    a1: (2 * (k * k - 1)) / a0,
    a2: (1 - k / q + k * k) / a0,
  };
}

/** Stage 2 — RLB weighting: high pass at ~38 Hz. */
function highPass(sampleRate: number): Biquad {
  const f0 = 38.13547087602444;
  const q = 0.5003270373238773;
  const k = Math.tan((Math.PI * f0) / sampleRate);
  const a0 = 1 + k / q + k * k;
  return { b0: 1, b1: -2, b2: 1, a1: (2 * (k * k - 1)) / a0, a2: (1 - k / q + k * k) / a0 };
}

function applyBiquad(input: Float32Array, f: Biquad): Float64Array {
  const out = new Float64Array(input.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < input.length; i++) {
    const x = input[i];
    const y = f.b0 * x + f.b1 * x1 + f.b2 * x2 - f.a1 * y1 - f.a2 * y2;
    out[i] = y;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
  }
  return out;
}

function kWeighted(channel: Float32Array, sampleRate: number): Float64Array {
  const shelved = applyBiquad(channel, highShelf(sampleRate));
  return applyBiquad(Float32Array.from(shelved), highPass(sampleRate));
}

/** Mean square of every gating block, summed over channels (weights 1). */
function blockPowers(weighted: readonly Float64Array[], sampleRate: number): number[] {
  const block = Math.round(BLOCK_SEC * sampleRate);
  const step = Math.round(STEP_SEC * sampleRate);
  const length = weighted[0]?.length ?? 0;
  const powers: number[] = [];
  for (let start = 0; start + block <= length; start += step) {
    let sum = 0;
    for (const channel of weighted) {
      let acc = 0;
      for (let i = start; i < start + block; i++) acc += channel[i] * channel[i];
      sum += acc / block;
    }
    powers.push(sum);
  }
  return powers;
}

function powerToLufs(power: number): number {
  return power > 0 ? LOUDNESS_OFFSET + 10 * Math.log10(power) : Number.NEGATIVE_INFINITY;
}

function meanPower(powers: readonly number[]): number {
  return powers.length === 0 ? 0 : powers.reduce((a, b) => a + b, 0) / powers.length;
}

/** Integrated loudness, LUFS (BS.1770-4 §2 gating). */
export function integratedLoudness(audio: PcmAudio): number {
  if (audio.channels.length === 0) return Number.NEGATIVE_INFINITY;
  const weighted = audio.channels.map((channel) => kWeighted(channel, audio.sampleRate));
  const powers = blockPowers(weighted, audio.sampleRate);
  const aboveAbsolute = powers.filter((p) => powerToLufs(p) > ABSOLUTE_GATE_LUFS);
  if (aboveAbsolute.length === 0) return Number.NEGATIVE_INFINITY;
  const relativeGate = powerToLufs(meanPower(aboveAbsolute)) + RELATIVE_GATE_LU;
  const gated = aboveAbsolute.filter((p) => powerToLufs(p) > relativeGate);
  return powerToLufs(meanPower(gated));
}

/** Hann-windowed sinc, one row of taps per oversampling phase (phase 0 = the original samples). */
function interpolatorPhases(): Float64Array[] {
  const half = INTERPOLATOR_TAPS_PER_PHASE / 2;
  const span = half * OVERSAMPLE;
  const phases: Float64Array[] = [];
  for (let phase = 0; phase < OVERSAMPLE; phase++) {
    const taps = new Float64Array(INTERPOLATOR_TAPS_PER_PHASE);
    for (let j = 0; j < INTERPOLATOR_TAPS_PER_PHASE; j++) {
      const t = j - half + 1 - phase / OVERSAMPLE;
      const sinc = t === 0 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t);
      const window = 0.5 * (1 + Math.cos((Math.PI * t * OVERSAMPLE) / span));
      taps[j] = sinc * window;
    }
    phases.push(taps);
  }
  return phases;
}

/** Samples on either side of `n` that the interpolator reads for the points between `n` and `n + 1`. */
export const TRUE_PEAK_SUPPORT_SAMPLES = INTERPOLATOR_TAPS_PER_PHASE / 2;

/** One interpolated point: the taps that fall outside the channel are skipped (only near its two ends). */
function interpolatedClipped(channel: Float32Array, base: number, taps: Float64Array): number {
  let acc = 0;
  for (let j = 0; j < INTERPOLATOR_TAPS_PER_PHASE; j++) {
    const index = base + j;
    if (index >= 0 && index < channel.length) acc += channel[index] * taps[j];
  }
  return acc;
}

/** One interpolated point whose taps all lie inside the channel — the same sum, in the same order, unchecked. */
function interpolatedInside(channel: Float32Array, base: number, taps: Float64Array): number {
  let acc = 0;
  for (let j = 0; j < INTERPOLATOR_TAPS_PER_PHASE; j++) acc += channel[base + j] * taps[j];
  return acc;
}

/**
 * The bounds are checked only where the taps reach past an end (`TRUE_PEAK_SUPPORT_SAMPLES` samples at each side);
 * inside, the SAME products are summed in the SAME order, so the envelope is bit-identical, only faster.
 */
function channelPeakEnvelope(channel: Float32Array, phases: readonly Float64Array[], out: Float32Array): void {
  const half = TRUE_PEAK_SUPPORT_SAMPLES;
  const firstInside = half - 1;
  const lastInside = channel.length - 1 - INTERPOLATOR_TAPS_PER_PHASE + half;
  for (let n = 0; n < channel.length; n++) {
    const base = n - half + 1;
    const inside = n >= firstInside && n <= lastInside;
    let peak = Math.abs(channel[n]);
    for (let p = 1; p < phases.length; p++) {
      const acc = inside ? interpolatedInside(channel, base, phases[p]) : interpolatedClipped(channel, base, phases[p]);
      peak = Math.max(peak, Math.abs(acc));
    }
    if (peak > out[n]) out[n] = peak;
  }
}

/**
 * Linear true-peak magnitude at every sample position (the sample and its 3 oversampled successors), as the
 * maximum over ALL channels (stereo-linked). The ONE interpolator: `truePeak` is its maximum and the true-peak
 * limiter (`true-peak-limiter.ts`) reads it, so the limiter cannot pass what the measurement then flags.
 */
export function truePeakEnvelope(audio: PcmAudio): Float32Array {
  const length = audio.channels[0]?.length ?? 0;
  const envelope = new Float32Array(length);
  const phases = interpolatorPhases();
  for (const channel of audio.channels) channelPeakEnvelope(channel, phases, envelope);
  return envelope;
}

/** True peak, dBTP (BS.1770-4 Annex 2 structure: 4× oversampling, absolute maximum). */
export function truePeak(audio: PcmAudio): number {
  const envelope = truePeakEnvelope(audio);
  let peak = 0;
  for (let i = 0; i < envelope.length; i++) if (envelope[i] > peak) peak = envelope[i];
  return peak > 0 ? 20 * Math.log10(peak) : Number.NEGATIVE_INFINITY;
}

export function measureLoudness(audio: PcmAudio): LoudnessMeasurement {
  return { integratedLufs: integratedLoudness(audio), truePeakDbtp: truePeak(audio) };
}

/**
 * Gain (dB) that brings the mix to `targetLufs` without pushing the true peak over `ceilingDbtp`.
 * Gain-only normalisation (no limiter): a quiet mix with a hot peak stays quiet — the preflight says so.
 * Silence ⇒ 0 dB.
 */
export function normalizationGainDb(measured: LoudnessMeasurement, targetLufs: number, ceilingDbtp: number): number {
  if (!Number.isFinite(measured.integratedLufs)) return 0;
  const toTarget = targetLufs - measured.integratedLufs;
  if (!Number.isFinite(measured.truePeakDbtp)) return toTarget;
  return Math.min(toTarget, ceilingDbtp - measured.truePeakDbtp);
}
