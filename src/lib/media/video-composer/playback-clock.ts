/**
 * ADR-957 · preview player — the PLAYBACK CLOCK: «which frame is on screen now?», as a pure function of a wall-clock
 * anchor and the time that has passed since it.
 *
 * 🔑 **Progress comes from elapsed time, never from counting `requestAnimationFrame` calls** (MDN rAF; Remotion
 *   `use-playback.ts`): a slow device or a busy main thread makes the preview SKIP frames — it never plays slower
 *   than the export, so the preview and the MP4 last exactly as long.
 * 🔑 **Anchor + elapsed, re-anchored on every seek/play/speed change**: a seek while playing, or a return from a hidden
 *   tab, starts counting again from the frame the human sees — there is no accumulated drift to correct.
 * 🔑 **The end frame is held exactly** (not loop): playback ends ON `frameCount − 1` (forward) or frame 0 (reverse).
 * 🔑 **J/K/L shuttle** (Resolve, Premiere, Avid): signed speed −4…4; repeated J or L doubles it (`shuttleRate`).
 *
 * No clock is read here (`nowMs` is passed in) ⇒ deterministic and testable; the React side lives in
 * `hooks/media/useTimelinePlayback`.
 *
 * @module lib/media/video-composer/playback-clock
 */

import { timelineFrameCount, timelineGeometry } from './timeline-timing';
import type { VideoTimeline } from './timeline-types';

/** How a timeline plays: its frame rate, its length in frames, and whether it starts over at the end. */
export interface PlaybackTiming {
  readonly fps: number;
  /** At least 1. */
  readonly frameCount: number;
  readonly loop: boolean;
}

/**
 * Signed playback speed: `1` = normal forward, `-1` = reverse, `2`/`4` = fast. Never `0`: a stopped playback is
 * «not playing», not «playing at speed 0».
 */
export type PlaybackRate = -4 | -2 | -1 | 1 | 2 | 4;

/** «Frame `frame` was on screen at wall-clock `atMs`, playing at `rate`» — the point the clock counts from. */
export interface PlaybackAnchor {
  readonly frame: number;
  readonly atMs: number;
  readonly rate: PlaybackRate;
}

export interface PlaybackTick {
  readonly frame: number;
  /** `true` once a non-looping playback has reached its end (last frame forward, frame 0 in reverse). */
  readonly ended: boolean;
}

/**
 * Floating-point slack for `elapsed × fps`: exactly 1000 ms at 30 fps must be frame 30, not 29.999… ⇒ 29.
 * Far below one frame at any real rate, so it can never advance a frame early.
 */
const FRAME_EPSILON = 1e-6;

/** The timing of a timeline — frame rate and length always from its profile (`timelineGeometry`), never the caller. */
export function playbackTiming(timeline: VideoTimeline, loop: boolean): PlaybackTiming {
  return { fps: timelineGeometry(timeline).fps, frameCount: timelineFrameCount(timeline), loop };
}

/** The last frame index of a playback. */
export function lastPlaybackFrame(timing: Pick<PlaybackTiming, 'frameCount'>): number {
  return Math.max(0, Math.floor(timing.frameCount) - 1);
}

/** Any requested frame → a frame that exists (whole, `0 … last`). Non-finite ⇒ 0. */
export function clampPlaybackFrame(frame: number, timing: Pick<PlaybackTiming, 'frameCount'>): number {
  if (!Number.isFinite(frame)) return 0;
  return Math.min(Math.max(Math.round(frame), 0), lastPlaybackFrame(timing));
}

export function anchorPlayback(frame: number, nowMs: number, rate: PlaybackRate = 1): PlaybackAnchor {
  return { frame, atMs: nowMs, rate };
}

/** The frame on screen at `nowMs` for a playback anchored at `anchor`. Time before the anchor counts as zero. */
export function playbackFrameAt(anchor: PlaybackAnchor, nowMs: number, timing: PlaybackTiming): PlaybackTick {
  const speed = Math.abs(anchor.rate);
  const elapsedFrames = Math.floor((Math.max(0, nowMs - anchor.atMs) * timing.fps * speed) / 1000 + FRAME_EPSILON);
  const raw = anchor.frame + Math.sign(anchor.rate) * elapsedFrames;
  const last = lastPlaybackFrame(timing);
  if (timing.loop) {
    const count = last + 1;
    return { frame: ((raw % count) + count) % count, ended: false };
  }
  if (anchor.rate > 0 && raw >= last) return { frame: last, ended: true };
  if (anchor.rate < 0 && raw <= 0) return { frame: 0, ended: true };
  return { frame: raw, ended: false };
}

/**
 * The frame a «play» starts from: where the playhead is — except at the end it is moving towards (last frame
 * forward, first frame in reverse) of a non-looping playback, where play starts over from the other end (what
 * every player does: YouTube, QuickTime, Resolve).
 */
export function playbackStartFrame(currentFrame: number, timing: PlaybackTiming, rate: PlaybackRate = 1): number {
  const frame = clampPlaybackFrame(currentFrame, timing);
  if (timing.loop) return frame;
  const last = lastPlaybackFrame(timing);
  if (rate > 0 && frame >= last) return 0;
  if (rate < 0 && frame <= 0) return last;
  return frame;
}

const SHUTTLE_STEPS: Readonly<Record<1 | -1, readonly PlaybackRate[]>> = {
  1: [1, 2, 4],
  [-1]: [-1, -2, -4],
};

/**
 * The next speed of a J (`direction = -1`) or L (`+1`) press: same direction while playing ⇒ double, up to
 * ×4; stopped or the other direction ⇒ normal speed in that direction.
 */
export function shuttleRate(current: PlaybackRate | null, direction: 1 | -1): PlaybackRate {
  const steps = SHUTTLE_STEPS[direction];
  if (current === null || Math.sign(current) !== direction) return steps[0];
  const index = steps.indexOf(current);
  return steps[Math.min(index + 1, steps.length - 1)];
}
