/**
 * ADR-957 §3.19 — the lane's pyramid hook: built off the render (sliced), memoised per buffer, and NEVER answering
 * with the pyramid of a buffer that is no longer the current one.
 */

import { renderHook, waitFor } from '@testing-library/react';

import { peakPyramidOf, type PeakSource } from '@/lib/media/video-composer';

import { usePeakPyramid } from '../usePeakPyramid';

function source(amplitude: number, length = 4096): PeakSource {
  const data = new Float32Array(length);
  for (let i = 0; i < length; i++) data[i] = i % 2 === 0 ? amplitude : -amplitude;
  return { numberOfChannels: 1, sampleRate: 48_000, length, getChannelData: () => data };
}

describe('usePeakPyramid', () => {
  it('no buffer ⇒ null', () => {
    const { result } = renderHook(() => usePeakPyramid(null));
    expect(result.current).toBeNull();
  });

  it('null while building, then the pyramid of THAT buffer (the one the sync path would build)', async () => {
    const buffer = source(0.5);
    const { result } = renderHook(() => usePeakPyramid(buffer));
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current).toBe(peakPyramidOf(buffer));
    expect(result.current?.levels[result.current.levels.length - 1].max[0]).toBeCloseTo(0.5);
  });

  it('a buffer already built answers on the FIRST render — no blink', () => {
    const buffer = source(0.25);
    const built = peakPyramidOf(buffer);
    const { result } = renderHook(() => usePeakPyramid(buffer));
    expect(result.current).toBe(built);
  });

  it('a new buffer never shows the old one’s pyramid: null until its own is built', async () => {
    const first = source(0.3);
    const second = source(0.9);
    const { result, rerender } = renderHook(({ buffer }) => usePeakPyramid(buffer), { initialProps: { buffer: first } });
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current?.levels[result.current.levels.length - 1].max[0]).toBeCloseTo(0.3);
    rerender({ buffer: second });
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current?.levels[result.current.levels.length - 1].max[0]).toBeCloseTo(0.9);
  });
});
