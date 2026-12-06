/**
 * @jest-environment node
 *
 * ADR-957 §3.19 — the loudness normalisation off the main thread (`normalize-loudness-client.ts`).
 *
 * ANCHOR: the Worker's answer is BIT-identical to `normalizeLoudness` on the main thread — on the gain-only path and on
 * the limiter path. The Worker is the real `serveWorkerRpc` behind `FakeWorker` (async, structured clone, transfer).
 */

import { FakeWorker } from '@/lib/workers/__tests__/fake-worker';

import type { PcmAudio } from '../audio/loudness';
import { normalizeLoudness, type NormalizedLoudness } from '../audio/normalize-loudness';
import { normalizeLoudnessOffThread } from '../audio/normalize-loudness-client';

const SAMPLE_RATE = 48_000;

function sine(freq: number, amplitude: number, seconds: number, phase = 0): Float32Array {
  const data = new Float32Array(Math.round(seconds * SAMPLE_RATE));
  for (let i = 0; i < data.length; i++) data[i] = amplitude * Math.sin((2 * Math.PI * freq * i) / SAMPLE_RATE + phase);
  return data;
}

/** Quiet, no transients ⇒ gain alone reaches the target. */
function quietStereo(): PcmAudio {
  return { sampleRate: SAMPLE_RATE, channels: [sine(440, 0.05, 0.6), sine(550, 0.04, 0.6, 1)] };
}

/**
 * A −17 dBFS bed with 0.5 ms bursts ⇒ the peaks rule the gain, the bed rules the loudness ⇒ the limiter must work
 * (the construction of `audio-true-peak-limiter.test.ts`; left and right differ, so the stereo link is exercised).
 */
function hotStereo(): PcmAudio {
  const bed = 10 ** (-17 / 20);
  const left = sine(1000, bed, 1.2);
  const right = sine(1000, bed * 0.8, 1.2, 1);
  for (let t = 0.2; t < 1.1; t += 0.3) {
    const at = Math.round(t * SAMPLE_RATE);
    left.set(sine(997, 0.9, 0.0005), at);
    right.set(sine(997, 0.6, 0.0005, 1), at);
  }
  return { sampleRate: SAMPLE_RATE, channels: [left, right] };
}

const copyOf = (audio: PcmAudio): PcmAudio => ({ sampleRate: audio.sampleRate, channels: audio.channels.map((c) => c.slice()) });

const bytesOf = (channel: Float32Array): Buffer => Buffer.from(channel.buffer, channel.byteOffset, channel.byteLength);

function expectBitIdentical(actual: NormalizedLoudness, expected: NormalizedLoudness): void {
  expect(actual.channels).toHaveLength(expected.channels.length);
  actual.channels.forEach((channel, c) => expect(bytesOf(channel).equals(bytesOf(expected.channels[c]))).toBe(true));
  expect(actual.loudness).toEqual(expected.loudness);
  expect(actual.gainDb).toBe(expected.gainDb);
  expect(actual.limiterReductionDb).toBe(expected.limiterReductionDb);
  expect(actual.limitedBy).toBe(expected.limitedBy);
}

function workerSpawn(): { readonly spawn: () => FakeWorker<PcmAudio, NormalizedLoudness>; readonly spawned: FakeWorker<PcmAudio, NormalizedLoudness>[] } {
  const spawned: FakeWorker<PcmAudio, NormalizedLoudness>[] = [];
  return {
    spawned,
    spawn: () => {
      const worker = new FakeWorker<PcmAudio, NormalizedLoudness>(normalizeLoudness);
      spawned.push(worker);
      return worker;
    },
  };
}

describe('normalizeLoudnessOffThread — the Worker answers exactly what the main thread would', () => {
  it.each([
    ['gain only', quietStereo],
    ['limiter', hotStereo],
  ])('%s ⇒ bit-identical channels and the same measurement', async (_name, make) => {
    const audio = make();
    const expected = normalizeLoudness(copyOf(audio));
    const { spawn, spawned } = workerSpawn();
    const actual = await normalizeLoudnessOffThread(copyOf(audio), undefined, { spawn });
    expect(spawned).toHaveLength(1);
    expectBitIdentical(actual, expected);
  });

  it('the limiter case really limits (the anchor is not two gain-only runs)', () => {
    expect(normalizeLoudness(hotStereo()).limiterReductionDb).toBeGreaterThan(0);
    expect(normalizeLoudness(quietStereo()).limiterReductionDb).toBe(0);
  });

  it('the channels MOVE to the Worker (zero-copy): the caller is left with detached buffers', async () => {
    const input = copyOf(hotStereo());
    const { spawn } = workerSpawn();
    await normalizeLoudnessOffThread(input, undefined, { spawn });
    input.channels.forEach((channel) => expect(channel.byteLength).toBe(0));
  });

  it('every call ends with its Worker terminated', async () => {
    const { spawn, spawned } = workerSpawn();
    await normalizeLoudnessOffThread(copyOf(quietStereo()), undefined, { spawn });
    expect(spawned[0].terminated).toBe(true);
  });

  it('no Worker in this browser ⇒ the SAME function on the main thread, same bits', async () => {
    const audio = hotStereo();
    const expected = normalizeLoudness(copyOf(audio));
    const actual = await normalizeLoudnessOffThread(copyOf(audio), undefined, { spawn: () => null });
    expectBitIdentical(actual, expected);
  });

  it('abort ⇒ AbortError and the Worker is terminated at once (no wait for the math)', async () => {
    const { spawn, spawned } = workerSpawn();
    const controller = new AbortController();
    const pending = normalizeLoudnessOffThread(copyOf(hotStereo()), controller.signal, { spawn });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(spawned[0].terminated).toBe(true);
  });

  it('a Worker that crashes ⇒ the call rejects (never hangs)', async () => {
    const { spawn, spawned } = workerSpawn();
    const pending = normalizeLoudnessOffThread(copyOf(quietStereo()), undefined, { spawn });
    spawned[0].crash('boom');
    await expect(pending).rejects.toThrow('boom');
  });
});
