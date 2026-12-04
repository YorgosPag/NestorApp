/**
 * ADR-957 §3.18 — hiding/showing the captions hands the player a NEW timeline object of the SAME length
 * (`withoutCaptions`) ⇒ a new `PlaybackTiming` identity. The playback must not restart: same frame, same state.
 */

import { act, renderHook } from '@testing-library/react';

import type { PlaybackTiming } from '@/lib/media/video-composer';

import { useTimelinePlayback } from '../useTimelinePlayback';

const timing = (): PlaybackTiming => ({ fps: 30, frameCount: 300, loop: false });

describe('useTimelinePlayback — a new timing of the same length', () => {
  it('keeps the frame', () => {
    const { result, rerender } = renderHook(({ t }) => useTimelinePlayback(t), { initialProps: { t: timing() } });
    act(() => result.current.seekFrame(120));
    rerender({ t: timing() });
    expect(result.current.frame).toBe(120);
  });

  it('keeps playing', () => {
    const { result, rerender } = renderHook(({ t }) => useTimelinePlayback(t), { initialProps: { t: timing() } });
    act(() => result.current.seekFrame(120));
    act(() => result.current.play());
    rerender({ t: timing() });
    expect(result.current.rate).toBe(1);
    expect(result.current.frame).toBeGreaterThanOrEqual(120);
    act(() => result.current.pause());
  });
});
