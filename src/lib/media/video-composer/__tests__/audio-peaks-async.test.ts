/**
 * ADR-957 §3.19 — the SLICED peak pyramid: the same values as the one-pass build, yielding on a 16 ms deadline (not
 * after every slice), cancellable, and sharing ONE memo with the sync path. Clock and yield are injected, so the
 * slicing is asserted without a browser and without timing the machine.
 */

import {
  buildPeakPyramid,
  buildPeakPyramidAsync,
  knownPeakPyramid,
  PEAK_BASE_SAMPLES,
  PEAK_YIELD_DEADLINE_MS,
  peakPyramidOf,
  peakPyramidOfAsync,
  yieldToMain,
  type PeakSource,
} from '../audio';

/** Samples per slice of the sliced build (2^16) — a signal of N slices makes exactly N deadline checks. */
const SLICE_SAMPLES = 2 ** 16;
const RATE = 48_000;

/** A deterministic, non-periodic signal in (-1, 1): every base block differs from its neighbours. */
function signal(length: number, seed: number): Float32Array {
  const data = new Float32Array(length);
  for (let i = 0; i < length; i++) data[i] = Math.sin(i * 0.013 + seed) * Math.cos(i * 0.00071 + 2 * seed) * 0.97;
  return data;
}

/** A clock that advances `stepMs` every time it is read. */
function steppingClock(stepMs: number): () => number {
  let t = 0;
  return () => {
    t += stepMs;
    return t;
  };
}

const noYield = (): Promise<void> => Promise.resolve();

function fakeSource(channels: readonly Float32Array[]): PeakSource & { getChannelData: jest.Mock } {
  return {
    numberOfChannels: channels.length,
    sampleRate: RATE,
    length: channels[0].length,
    getChannelData: jest.fn((c: number) => channels[c]),
  };
}

describe('buildPeakPyramidAsync', () => {
  it('produces EXACTLY the one-pass pyramid — every level, every peak — across slices and a partial last block', async () => {
    const length = 3 * SLICE_SAMPLES + 5 * PEAK_BASE_SAMPLES + 17;
    const channels = [signal(length, 1), signal(length, 2)];
    const sync = buildPeakPyramid(channels, RATE, length);
    const sliced = await buildPeakPyramidAsync(channels, RATE, length, { now: steppingClock(20), yieldToMain: noYield });
    expect(sliced.levels.length).toBe(sync.levels.length);
    sliced.levels.forEach((level, i) => {
      expect(level.samplesPerPeak).toBe(sync.levels[i].samplesPerPeak);
      expect(Array.from(level.min)).toEqual(Array.from(sync.levels[i].min));
      expect(Array.from(level.max)).toEqual(Array.from(sync.levels[i].max));
    });
  });

  it('yields after every slice when each slice runs past the deadline', async () => {
    const length = 4 * SLICE_SAMPLES;
    const yieldSpy = jest.fn(noYield);
    // Every read of the clock is 20 ms later ⇒ each slice measures 20 ms > 16 ms.
    await buildPeakPyramidAsync([signal(length, 3)], RATE, length, { now: steppingClock(20), yieldToMain: yieldSpy });
    expect(yieldSpy).toHaveBeenCalledTimes(4);
  });

  it('yields on the DEADLINE, not after every slice: cheap slices run back to back', async () => {
    const length = 4 * SLICE_SAMPLES;
    const yieldSpy = jest.fn(noYield);
    // 5 ms per slice ⇒ 5, 10, 15 stay within 16 ms; the 4th check (20 ms) is the first past it.
    await buildPeakPyramidAsync([signal(length, 4)], RATE, length, { now: steppingClock(5), yieldToMain: yieldSpy });
    expect(yieldSpy).toHaveBeenCalledTimes(1);
  });

  it('the deadline is one 60 Hz frame', () => {
    expect(PEAK_YIELD_DEADLINE_MS).toBe(16);
  });

  it('an already aborted signal rejects with an AbortError before any work', async () => {
    const controller = new AbortController();
    controller.abort();
    const yieldSpy = jest.fn(noYield);
    const run = buildPeakPyramidAsync([signal(SLICE_SAMPLES, 5)], RATE, SLICE_SAMPLES, {
      signal: controller.signal,
      yieldToMain: yieldSpy,
    });
    await expect(run).rejects.toMatchObject({ name: 'AbortError' });
    expect(yieldSpy).not.toHaveBeenCalled();
  });

  it('aborting while it is yielded stops it at the next slice', async () => {
    const length = 4 * SLICE_SAMPLES;
    const controller = new AbortController();
    const yieldSpy = jest.fn(async () => controller.abort());
    const run = buildPeakPyramidAsync([signal(length, 6)], RATE, length, {
      signal: controller.signal,
      now: steppingClock(20),
      yieldToMain: yieldSpy,
    });
    await expect(run).rejects.toMatchObject({ name: 'AbortError' });
    expect(yieldSpy).toHaveBeenCalledTimes(1);
  });
});

describe('peakPyramidOfAsync', () => {
  it('shares ONE memo with peakPyramidOf: built once, by either path', async () => {
    const source = fakeSource([signal(SLICE_SAMPLES, 7)]);
    expect(knownPeakPyramid(source)).toBeUndefined();
    const sliced = await peakPyramidOfAsync(source, { yieldToMain: noYield });
    expect(knownPeakPyramid(source)).toBe(sliced);
    expect(peakPyramidOf(source)).toBe(sliced);
    expect(await peakPyramidOfAsync(source)).toBe(sliced);
    expect(source.getChannelData).toHaveBeenCalledTimes(1);
  });

  it('returns the pyramid a sync build already stored, without reading the samples again', async () => {
    const source = fakeSource([signal(SLICE_SAMPLES, 8)]);
    const sync = peakPyramidOf(source);
    expect(await peakPyramidOfAsync(source)).toBe(sync);
    expect(source.getChannelData).toHaveBeenCalledTimes(1);
  });

  it('an aborted build stores nothing — the next request builds afresh', async () => {
    const source = fakeSource([signal(2 * SLICE_SAMPLES, 9)]);
    const controller = new AbortController();
    controller.abort();
    await expect(peakPyramidOfAsync(source, { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(knownPeakPyramid(source)).toBeUndefined();
    const built = await peakPyramidOfAsync(source, { yieldToMain: noYield });
    expect(knownPeakPyramid(source)).toBe(built);
  });
});

describe('yieldToMain', () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'scheduler');
    jest.useRealTimers();
  });

  it('uses scheduler.yield() where the browser has it', async () => {
    const yieldFn = jest.fn(() => Promise.resolve());
    Reflect.set(globalThis, 'scheduler', { yield: yieldFn });
    await yieldToMain();
    expect(yieldFn).toHaveBeenCalledTimes(1);
  });

  it('falls back to a setTimeout(0) macrotask without it', async () => {
    jest.useFakeTimers();
    let resolved = false;
    const pending = yieldToMain().then(() => {
      resolved = true;
    });
    await Promise.resolve();
    expect(resolved).toBe(false);
    jest.advanceTimersByTime(0);
    await pending;
    expect(resolved).toBe(true);
  });
});
