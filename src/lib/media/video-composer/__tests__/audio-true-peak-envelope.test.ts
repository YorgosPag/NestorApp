/**
 * @jest-environment node
 *
 * ADR-957 §3.19 — the 4× true-peak interpolator checks bounds ONLY near the two ends (`loudness.ts`,
 * `channelPeakEnvelope`). ANCHOR: the envelope is BIT-identical to the bounds-checked-everywhere version it replaced.
 *
 * The golden digests were produced by the PREVIOUS implementation (every tap bounds-checked) on 2026-12-06, before the
 * change, on the same deterministic signals. Lengths 1–18 cover every way the 12 taps can reach past one end or both
 * (support = 6 samples each side); 4096 covers the interior. A different digest = different samples, not "close enough".
 */

import { createHash } from 'node:crypto';

import { truePeakEnvelope } from '../audio/loudness';

/** Deterministic noise in [−1, 1): integer LCG (Numerical Recipes), so the samples are the same on every machine. */
function lcg(seed: number, length: number): Float32Array {
  const out = new Float32Array(length);
  let state = seed >>> 0;
  for (let i = 0; i < length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    out[i] = (state / 4294967296) * 2 - 1;
  }
  return out;
}

const GOLDEN: readonly (readonly [number, string])[] = [
  [1, '798205d5046f889e156afc4ce7c1ca263a60514a5148eae67470efe93304fd36'],
  [5, 'f0addfee416ad861479a35f2fef0909bed6ce950f8acc594c4c652fab3b6ed01'],
  [6, 'ef07eb00d0f61d01c81df29cfd0c87dcb464c69337f6e48f6acba47551cf1165'],
  [11, '10c6dad7e22eaa176d0dc81ab47b20186b5d52d15ffb1e6819d11d1a6a75c4cc'],
  [12, '3f8cc75cafda487c1a45da58cd2fa6b093db75a65e24398d98dcf9d24b34439e'],
  [13, '055fe4dab101b8d6c3ceb26760761ae472100386b690620364403e5c7ee9072e'],
  [18, '1a4052c889dbe59931f4cd8e5ccb83c53b0b08ce15ac1eb34a7b37028c6f2e21'],
  [4096, '76e7abfac3b6c5bad7328289f4cfffba5db00823c28c9343532624cad0e64216'],
];

describe('truePeakEnvelope — bounds checked only at the ends, same bits as checking every tap', () => {
  it.each(GOLDEN)('length %i (stereo) ⇒ the digest of the bounds-checked-everywhere envelope', (length, digest) => {
    const envelope = truePeakEnvelope({ sampleRate: 48_000, channels: [lcg(length, length), lcg(length + 1, length)] });
    expect(envelope).toHaveLength(length);
    expect(createHash('sha256').update(Buffer.from(envelope.buffer)).digest('hex')).toBe(digest);
  });

  it('an empty channel ⇒ an empty envelope', () => {
    expect(truePeakEnvelope({ sampleRate: 48_000, channels: [new Float32Array(0)] })).toHaveLength(0);
  });
});
