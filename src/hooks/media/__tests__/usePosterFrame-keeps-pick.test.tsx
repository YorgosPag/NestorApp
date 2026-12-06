/**
 * ADR-957 §3.31 — `usePosterFrame`: the cover picked by hand KEEPS ITS FRAME when the suggestions are made again (a
 * layer edit · a transition · a rebuilt source = a new timeline); only `choose` / `release` change it; a late render
 * never overwrites a newer pick. Canvas, scoring and rendering are the boundary (jsdom has no canvas).
 */
import { act, renderHook, waitFor } from '@testing-library/react';

import type { TimelineAssets, VideoTimeline } from '@/lib/media/video-composer';
import { chapter, scene, timeline } from '@/lib/media/video-composer/__tests__/timeline-fixtures';

import { usePosterFrame } from '../usePosterFrame';

let mockRenderDelay: (frame: number) => Promise<void> = () => Promise.resolve();

jest.mock('@/lib/media/video-composer', () => {
  const actual = jest.requireActual<typeof import('@/lib/media/video-composer')>('@/lib/media/video-composer');
  return {
    ...actual,
    coverCandidateFrames: () => [{ frame: 1 }, { frame: 2 }],
    scoreCoverFrame: () => ({ dark: false, sharpness: 1 }),
    rankCoverCandidates: (scored: readonly { readonly frame: number }[]) => scored,
    renderCoverFrame: async (_t: unknown, frame: number) => {
      await mockRenderDelay(frame);
      return new Blob([String(frame)]);
    },
  };
});

let urlCount = 0;
beforeAll(() => {
  Object.assign(URL, { createObjectURL: () => `blob:${++urlCount}`, revokeObjectURL: () => undefined });
});

const ASSETS: TimelineAssets = new Map();
const reel = (): VideoTimeline => timeline([chapter('c', [scene('a', 4), scene('b', 4)])]);

describe('usePosterFrame — the hand-picked cover keeps its frame (§3.31)', () => {
  it('new suggestions (a new timeline) keep the pick; release drops it', async () => {
    const hook = renderHook(({ t }) => usePosterFrame(t, ASSETS), { initialProps: { t: reel() } });
    await waitFor(() => expect(hook.result.current.status).toBe('ready'));
    await act(() => hook.result.current.choose(40));
    expect(hook.result.current.pickedFrame).toBe(40);
    hook.rerender({ t: reel() });
    await waitFor(() => expect(hook.result.current.status).toBe('ready'));
    await waitFor(() => expect(hook.result.current.cover?.frame).toBe(40));
    expect(hook.result.current.pickedFrame).toBe(40);
    act(() => hook.result.current.release());
    expect(hook.result.current.pickedFrame).toBeNull();
    expect(hook.result.current.cover?.frame).toBe(1);
  });

  it('the latest request wins: a slow older render never overwrites a newer pick', async () => {
    const hook = renderHook(() => usePosterFrame(reel(), ASSETS));
    await waitFor(() => expect(hook.result.current.status).toBe('ready'));
    let finishSlow: () => void = () => undefined;
    mockRenderDelay = (frame) => (frame === 30 ? new Promise((resolve) => { finishSlow = resolve; }) : Promise.resolve());
    let slow: Promise<void> = Promise.resolve();
    act(() => { slow = hook.result.current.choose(30); });
    await act(() => hook.result.current.choose(50));
    finishSlow();
    await act(() => slow);
    expect(hook.result.current.pickedFrame).toBe(50);
    mockRenderDelay = () => Promise.resolve();
  });
});
