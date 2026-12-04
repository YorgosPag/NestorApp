/**
 * ADR-957 · preview player — the playback clock is a pure function of (anchor, now, timing).
 *
 * What each group guards:
 *  1. TIME, NOT rAF COUNT — the frame comes from elapsed milliseconds; a late callback skips frames, never slows.
 *  2. ENDS ARE HELD — non-looping playback stops ON the last frame (forward) / frame 0 (reverse) and says so.
 *  3. LOOP WRAPS — both directions, never a negative frame.
 *  4. SHUTTLE — J/L double up to ×4 in their direction, flip to ×1 on the other.
 */

import {
  anchorPlayback,
  clampPlaybackFrame,
  playbackFrameAt,
  playbackStartFrame,
  shuttleRate,
  type PlaybackTiming,
} from '../playback-clock';

const ONCE: PlaybackTiming = { fps: 30, frameCount: 90, loop: false };
const LOOPED: PlaybackTiming = { ...ONCE, loop: true };

describe('playbackFrameAt — progress from elapsed time', () => {
  it('advances one frame per 1/fps second', () => {
    const anchor = anchorPlayback(0, 1000);
    expect(playbackFrameAt(anchor, 1000, ONCE).frame).toBe(0);
    expect(playbackFrameAt(anchor, 1000 + 1000 / 30, ONCE).frame).toBe(1);
    expect(playbackFrameAt(anchor, 2000, ONCE).frame).toBe(30);
  });

  it('skips frames after a late callback instead of slowing down', () => {
    expect(playbackFrameAt(anchorPlayback(10, 0), 500, ONCE).frame).toBe(25);
  });

  it('counts time before the anchor as zero', () => {
    expect(playbackFrameAt(anchorPlayback(5, 1000), 900, ONCE)).toEqual({ frame: 5, ended: false });
  });

  it('scales by the shuttle speed', () => {
    expect(playbackFrameAt(anchorPlayback(0, 0, 2), 1000, ONCE).frame).toBe(60);
    expect(playbackFrameAt(anchorPlayback(60, 0, -1), 1000, ONCE).frame).toBe(30);
  });
});

describe('playbackFrameAt — ends are held exactly', () => {
  it('holds the last frame and reports the end (forward)', () => {
    expect(playbackFrameAt(anchorPlayback(80, 0), 10_000, ONCE)).toEqual({ frame: 89, ended: true });
  });

  it('holds frame 0 and reports the end (reverse)', () => {
    expect(playbackFrameAt(anchorPlayback(10, 0, -4), 10_000, ONCE)).toEqual({ frame: 0, ended: true });
  });

  it('wraps when looping, in both directions, never negative', () => {
    expect(playbackFrameAt(anchorPlayback(89, 0), 1000 / 30, LOOPED)).toEqual({ frame: 0, ended: false });
    expect(playbackFrameAt(anchorPlayback(0, 0, -1), 1000 / 30, LOOPED)).toEqual({ frame: 89, ended: false });
  });
});

describe('playbackStartFrame / clampPlaybackFrame', () => {
  it('starts over from the other end when play is pressed at the end it moves towards', () => {
    expect(playbackStartFrame(89, ONCE)).toBe(0);
    expect(playbackStartFrame(0, ONCE, -1)).toBe(89);
    expect(playbackStartFrame(40, ONCE)).toBe(40);
    expect(playbackStartFrame(89, LOOPED)).toBe(89);
  });

  it('clamps to an existing whole frame', () => {
    expect(clampPlaybackFrame(-3, ONCE)).toBe(0);
    expect(clampPlaybackFrame(1e9, ONCE)).toBe(89);
    expect(clampPlaybackFrame(12.6, ONCE)).toBe(13);
    expect(clampPlaybackFrame(Number.NaN, ONCE)).toBe(0);
  });
});

describe('shuttleRate — J/K/L', () => {
  it('starts at normal speed in the pressed direction', () => {
    expect(shuttleRate(null, 1)).toBe(1);
    expect(shuttleRate(null, -1)).toBe(-1);
  });

  it('doubles in the same direction up to ×4', () => {
    expect(shuttleRate(1, 1)).toBe(2);
    expect(shuttleRate(2, 1)).toBe(4);
    expect(shuttleRate(4, 1)).toBe(4);
    expect(shuttleRate(-2, -1)).toBe(-4);
  });

  it('flips to normal speed in the other direction', () => {
    expect(shuttleRate(4, -1)).toBe(-1);
    expect(shuttleRate(-2, 1)).toBe(1);
  });
});
