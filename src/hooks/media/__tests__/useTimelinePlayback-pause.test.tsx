/**
 * ADR-957 §3.15 — PAUSE STOPS THE CLOCK AT ONCE. `pause()` only asks React for `rate = null`; the running clock's
 * cleanup (`cancelAnimationFrame`) comes with the NEXT commit. An animation frame already scheduled in between must
 * not move the picture: one frame after «stop» (the export suspending a playing player, K, the pause button, a hidden
 * tab) is a frame nobody asked for.
 *
 * The animation-frame queue and the clock are driven by hand, so the race is reproduced deterministically.
 */

import { act, renderHook } from '@testing-library/react';

import type { PlaybackTiming } from '@/lib/media/video-composer';

import { useTimelinePlayback } from '../useTimelinePlayback';

const timing: PlaybackTiming = { fps: 30, frameCount: 300, loop: false };

let nowMs = 0;
let nextHandle = 0;
const queue = new Map<number, FrameRequestCallback>();

/** Runs every animation frame pending NOW at time `atMs` (frames they request go to the next round). */
function runAnimationFrames(atMs: number): void {
  nowMs = atMs;
  const due = [...queue.entries()];
  queue.clear();
  for (const [, callback] of due) callback(atMs);
}

beforeEach(() => {
  nowMs = 0;
  queue.clear();
  jest.spyOn(performance, 'now').mockImplementation(() => nowMs);
  jest.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    nextHandle += 1;
    queue.set(nextHandle, callback);
    return nextHandle;
  });
  jest.spyOn(window, 'cancelAnimationFrame').mockImplementation((handle) => {
    queue.delete(handle);
  });
});

afterEach(() => jest.restoreAllMocks());

describe('useTimelinePlayback — pause with an animation frame still pending', () => {
  it('advances while playing (the harness drives the clock)', () => {
    const { result } = renderHook(() => useTimelinePlayback(timing));
    act(() => result.current.seekFrame(10));
    act(() => result.current.play());
    act(() => runAnimationFrames(1000));
    expect(result.current.frame).toBe(40);
  });

  it('does not move the frame once pause() was called', () => {
    const { result } = renderHook(() => useTimelinePlayback(timing));
    act(() => result.current.seekFrame(10));
    act(() => result.current.play());
    act(() => runAnimationFrames(1000));
    const pausedAt = result.current.frame;
    act(() => {
      result.current.pause();
      runAnimationFrames(2000); // the frame scheduled before the pause fires before React commits rate = null
    });
    expect(result.current.rate).toBeNull();
    expect(result.current.frame).toBe(pausedAt);
  });

  it('does not move the frame once toggle() paused it', () => {
    const { result } = renderHook(() => useTimelinePlayback(timing));
    act(() => result.current.play());
    act(() => runAnimationFrames(500));
    const pausedAt = result.current.frame;
    act(() => {
      result.current.toggle();
      runAnimationFrames(1500);
    });
    expect(result.current.rate).toBeNull();
    expect(result.current.frame).toBe(pausedAt);
  });

  it('keeps playing after pause + play in the same batch (rate unchanged ⇒ the clock effect does not re-run)', () => {
    const { result } = renderHook(() => useTimelinePlayback(timing));
    act(() => result.current.play());
    act(() => runAnimationFrames(1000));
    expect(result.current.frame).toBe(30);
    act(() => {
      result.current.pause();
      result.current.play();
    });
    act(() => runAnimationFrames(1500));
    act(() => runAnimationFrames(2000));
    expect(result.current.rate).toBe(1);
    expect(result.current.frame).toBe(60);
  });
});
