/**
 * ADR-957 §3.19 — the true-peak limiter (look-ahead, stereo-linked) and the normalisation that uses it
 * (gain first, limiter only when gain alone cannot reach −14 LUFS under −1 dBTP — the FFmpeg `loudnorm` order).
 *
 * Every ceiling claim is checked with the MEASUREMENT (`truePeak`), never with the limiter's own numbers.
 */

import { AUDIO_MIX } from '@/config/media-constants';
import { integratedLoudness, limitTruePeak, normalizeLoudness, truePeak, type PcmAudio } from '../audio';

const SAMPLE_RATE = 48_000;
const CEILING = AUDIO_MIX.truePeakCeilingDbtp;
const PARAMS = { ceilingDbtp: CEILING, ...AUDIO_MIX.limiter };
const EPSILON_DB = 1e-3;

function sine(freq: number, amplitude: number, seconds: number, phase = 0): Float32Array {
  const data = new Float32Array(Math.round(seconds * SAMPLE_RATE));
  for (let i = 0; i < data.length; i++) data[i] = amplitude * Math.sin((2 * Math.PI * freq * i) / SAMPLE_RATE + phase);
  return data;
}

/** Overwrites `[startSec, startSec + seconds)` with a louder tone — the transient the limiter must catch. */
function withBurst(base: Float32Array, startSec: number, seconds: number, amplitude: number, phase = 0): Float32Array {
  const out = base.slice();
  const start = Math.round(startSec * SAMPLE_RATE);
  const burst = sine(997, amplitude, seconds, phase);
  out.set(burst, start);
  return out;
}

const BURST_START_SEC = 0.2;
const BURST_START = Math.round(BURST_START_SEC * SAMPLE_RATE);

/** Left and right carry DIFFERENT bursts (amplitude and phase), so a per-channel gain would show. */
function hotStereo(): PcmAudio {
  const left = withBurst(sine(997, 0.2, 0.5), BURST_START_SEC, 0.05, 1.2);
  const right = withBurst(sine(997, 0.15, 0.5, 1), BURST_START_SEC, 0.05, 0.7, 1);
  return { sampleRate: SAMPLE_RATE, channels: [left, right] };
}

/** out / in where the input is clearly non-zero, else NaN. */
function gainOf(input: Float32Array, output: Float32Array, n: number): number {
  return Math.abs(input[n]) > 0.05 ? output[n] / input[n] : Number.NaN;
}

describe('limitTruePeak', () => {
  it('the OUTPUT never exceeds the ceiling, measured with the 4× true-peak meter', () => {
    const audio = hotStereo();
    expect(truePeak(audio)).toBeGreaterThan(CEILING);
    const limited = limitTruePeak(audio, PARAMS);
    const measured = truePeak({ sampleRate: SAMPLE_RATE, channels: limited.channels });
    expect(measured).toBeLessThanOrEqual(CEILING + EPSILON_DB);
    expect(limited.truePeakDbtp).toBeCloseTo(measured, 2);
    expect(limited.maxReductionDb).toBeGreaterThan(0);
  });

  it('under the ceiling ⇒ the very same samples (bit-identical, no copy, no reduction)', () => {
    const audio: PcmAudio = { sampleRate: SAMPLE_RATE, channels: [sine(997, 0.5, 0.3), sine(997, 0.4, 0.3, 1)] };
    const limited = limitTruePeak(audio, PARAMS);
    expect(limited.channels[0]).toBe(audio.channels[0]);
    expect(limited.channels[1]).toBe(audio.channels[1]);
    expect(limited.maxReductionDb).toBe(0);
  });

  it('never writes its input', () => {
    const audio = hotStereo();
    const before = audio.channels.map((channel) => channel.slice());
    limitTruePeak(audio, PARAMS);
    expect(audio.channels).toEqual(before);
  });

  it('is deterministic: same input ⇒ same samples', () => {
    const first = limitTruePeak(hotStereo(), PARAMS);
    const second = limitTruePeak(hotStereo(), PARAMS);
    expect(second.channels).toEqual(first.channels);
    expect(second.maxReductionDb).toBe(first.maxReductionDb);
  });

  it('no time shift: far from the transient the samples are untouched, inside it the waveform is only scaled', () => {
    const audio = hotStereo();
    const [left] = limitTruePeak(audio, PARAMS).channels;
    const far = Math.round(0.05 * SAMPLE_RATE);
    for (let n = far; n < far + 200; n++) expect(left[n]).toBe(audio.channels[0][n]);
    // Mid-burst the reduction is steady: a delayed signal would make out/in swing wildly from sample to sample.
    const mid = BURST_START + Math.round(0.025 * SAMPLE_RATE);
    const gains = Array.from({ length: 200 }, (_, i) => gainOf(audio.channels[0], left, mid + i)).filter(Number.isFinite);
    expect(gains.length).toBeGreaterThan(100);
    expect(Math.max(...gains) - Math.min(...gains)).toBeLessThan(1e-3);
    expect(Math.min(...gains)).toBeGreaterThan(0);
  });

  it('stereo-linked: ONE gain for both channels at every sample (the image never shifts)', () => {
    const audio = hotStereo();
    const [left, right] = limitTruePeak(audio, PARAMS).channels;
    for (let n = BURST_START - 600; n < BURST_START + 3000; n++) {
      const l = gainOf(audio.channels[0], left, n);
      const r = gainOf(audio.channels[1], right, n);
      if (Number.isFinite(l) && Number.isFinite(r)) expect(l).toBeCloseTo(r, 5);
    }
  });

  it('look-ahead: the reduction starts BEFORE the transient and ramps — no instant gain step (no click)', () => {
    const audio = hotStereo();
    const [left] = limitTruePeak(audio, PARAMS).channels;
    const halfLookahead = Math.round((AUDIO_MIX.limiter.lookaheadSec / 2) * SAMPLE_RATE);
    const before = Array.from({ length: 40 }, (_, i) => gainOf(audio.channels[0], left, BURST_START - halfLookahead - i))
      .filter(Number.isFinite);
    expect(before.length).toBeGreaterThan(0);
    expect(Math.min(...before)).toBeLessThan(0.99);
    let worstStep = 0;
    let previous = Number.NaN;
    for (let n = BURST_START - 4 * halfLookahead; n < BURST_START + 200; n++) {
      const g = gainOf(audio.channels[0], left, n);
      if (Number.isFinite(g) && Number.isFinite(previous)) worstStep = Math.max(worstStep, Math.abs(g - previous));
      previous = g;
    }
    expect(worstStep).toBeLessThan(0.005);
  });
});

/** A quiet bed with short loud transients: the crest factor of solo piano, the case gain alone cannot fix. */
function bedWithTransients(bedLufs: number): PcmAudio {
  let channel = sine(1000, 10 ** (bedLufs / 20), 3);
  // 0.5 ms bursts: the peaks rule the gain, the bed rules the loudness (as with a struck piano note).
  for (let t = 0.3; t < 2.8; t += 0.5) channel = withBurst(channel, t, 0.0005, 0.9);
  return { sampleRate: SAMPLE_RATE, channels: [channel, channel.slice()] };
}

describe('normalizeLoudness — gain first, limiter only when needed', () => {
  it('enough peak headroom ⇒ gain only: no limiter, exactly −14 LUFS', () => {
    const tone = sine(1000, 10 ** (-23 / 20), 3);
    const result = normalizeLoudness({ sampleRate: SAMPLE_RATE, channels: [tone, tone.slice()] });
    expect(result.limiterReductionDb).toBe(0);
    expect(result.limitedBy).toBeNull();
    expect(result.gainDb).toBeCloseTo(9, 1);
    expect(result.loudness.integratedLufs).toBeCloseTo(AUDIO_MIX.targetLufs, 1);
  });

  it('transients in the way, target within reach ⇒ the limiter reaches −14 LUFS under −1 dBTP', () => {
    const result = normalizeLoudness(bedWithTransients(-17));
    const out = { sampleRate: SAMPLE_RATE, channels: result.channels };
    expect(result.limiterReductionDb).toBeGreaterThan(0);
    expect(result.limiterReductionDb).toBeLessThanOrEqual(AUDIO_MIX.limiter.maxReductionDb + EPSILON_DB);
    expect(result.limitedBy).toBeNull();
    expect(Math.abs(integratedLoudness(out) - AUDIO_MIX.targetLufs)).toBeLessThanOrEqual(AUDIO_MIX.loudnessToleranceLu);
    expect(truePeak(out)).toBeLessThanOrEqual(CEILING + EPSILON_DB);
  });

  it('target out of reach ⇒ at most maxReductionDb of limiting, quieter ON PURPOSE, and it says so', () => {
    const input = bedWithTransients(-30);
    const result = normalizeLoudness(input);
    const out = { sampleRate: SAMPLE_RATE, channels: result.channels };
    expect(result.limitedBy).toBe('true-peak');
    expect(result.limiterReductionDb).toBeLessThanOrEqual(AUDIO_MIX.limiter.maxReductionDb + 0.1);
    expect(truePeak(out)).toBeLessThanOrEqual(CEILING + EPSILON_DB);
    expect(integratedLoudness(out)).toBeLessThan(AUDIO_MIX.targetLufs - AUDIO_MIX.loudnessToleranceLu);
    // …but louder than gain alone could make it (the limiter did buy headroom).
    const gainOnlyLufs = integratedLoudness(input) + (CEILING - truePeak(input));
    expect(integratedLoudness(out)).toBeGreaterThan(gainOnlyLufs + AUDIO_MIX.limiter.maxReductionDb / 2);
  });

  it('silence stays silence (no gain, no limiter)', () => {
    const silent = new Float32Array(SAMPLE_RATE);
    const result = normalizeLoudness({ sampleRate: SAMPLE_RATE, channels: [silent, silent.slice()] });
    expect(result.gainDb).toBe(0);
    expect(result.limitedBy).toBeNull();
    expect(result.loudness.integratedLufs).toBe(Number.NEGATIVE_INFINITY);
  });
});
