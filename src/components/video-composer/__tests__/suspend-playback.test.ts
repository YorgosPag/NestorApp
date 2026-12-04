/**
 * ADR-957 §3.15 — a SUSPENDED player (an MP4 is exporting) must not start playback, not even one frame: play and
 * shuttle are no-ops, toggle can only pause what already runs; stepping and seeking stay available (no loop).
 */

import type { TimelinePlayback } from '@/hooks/media/useTimelinePlayback';

import { suspendPlayback } from '../use-timeline-player-engine';

function fakePlayback(rate: TimelinePlayback['rate']): TimelinePlayback {
  return {
    frame: 12,
    rate,
    play: jest.fn(),
    pause: jest.fn(),
    toggle: jest.fn(),
    shuttle: jest.fn(),
    seekFrame: jest.fn(),
    stepFrames: jest.fn(),
  };
}

describe('suspendPlayback', () => {
  it('returns the same playback when not suspended', () => {
    const playback = fakePlayback(null);
    expect(suspendPlayback(playback, false)).toBe(playback);
  });

  it('ignores play, shuttle and toggle while stopped', () => {
    const playback = fakePlayback(null);
    const suspended = suspendPlayback(playback, true);
    suspended.play();
    suspended.shuttle(1);
    suspended.shuttle(-1);
    suspended.toggle();
    expect(playback.play).not.toHaveBeenCalled();
    expect(playback.shuttle).not.toHaveBeenCalled();
    expect(playback.toggle).not.toHaveBeenCalled();
    expect(playback.pause).not.toHaveBeenCalled();
  });

  it('turns toggle into pause while something still runs', () => {
    const playback = fakePlayback(1);
    suspendPlayback(playback, true).toggle();
    expect(playback.pause).toHaveBeenCalledTimes(1);
    expect(playback.toggle).not.toHaveBeenCalled();
  });

  it('keeps stepping and seeking available', () => {
    const playback = fakePlayback(null);
    const suspended = suspendPlayback(playback, true);
    suspended.stepFrames(1);
    suspended.seekFrame(0);
    expect(playback.stepFrames).toHaveBeenCalledWith(1);
    expect(playback.seekFrame).toHaveBeenCalledWith(0);
  });
});
