'use client';

/**
 * ADR-957 §3.19 — the player SOUNDS: it plays THE rendered mix (`useTimelineAudioMix`) in step with the picture.
 * No second mixer — one `AudioBufferSourceNode` over the very buffer the export encodes.
 *
 * - Picture is the master clock: sound starts at `frame / fps` when playback starts at normal speed, and is
 *   restarted from the picture whenever the two drift apart by more than `RESYNC_FRAMES` (a seek, a loop wrap).
 *   Any other speed (J/L shuttle, reverse) is silent — scrubbed audio is out of scope.
 * - Autoplay policy: the AudioContext is created/resumed only after the person has interacted with the page
 *   (`navigator.userActivation.hasBeenActive`); an autoPlay reel stays silent until the first gesture, with no
 *   console warning. No buffer ⇒ no AudioContext at all.
 * - Cleanup: the source is stopped and disconnected on pause, seek, buffer change and unmount; the context is
 *   closed on unmount.
 *
 * @module hooks/media/useMixPlayback
 */

import { useEffect, useRef } from 'react';

import type { TimelinePlayback } from './useTimelinePlayback';

/** Picture/sound drift (in frames) beyond which the sound is restarted from the picture. */
export const RESYNC_FRAMES = 3;

/** Where the sound must be for this frame, seconds. */
export function mixOffsetSec(frame: number, fps: number): number {
  return Math.max(0, frame / fps);
}

/** True when the sound started at `startFrame` (`elapsedSec` ago) no longer matches the picture's `frame`. */
export function mixOutOfSync(frame: number, startFrame: number, elapsedSec: number, fps: number): boolean {
  return Math.abs(frame - (startFrame + elapsedSec * fps)) > RESYNC_FRAMES;
}

interface Running {
  readonly source: AudioBufferSourceNode;
  readonly startFrame: number;
  readonly startedAt: number;
}

function hasUserActivation(): boolean {
  return typeof navigator !== 'undefined' && navigator.userActivation?.hasBeenActive === true;
}

export interface MixPlaybackInput {
  /** The rendered mix, or `null` ⇒ silence (and no AudioContext). */
  readonly buffer: AudioBuffer | null;
  readonly playback: Pick<TimelinePlayback, 'frame' | 'rate'>;
  readonly fps: number;
}

export function useMixPlayback({ buffer, playback, fps }: MixPlaybackInput): void {
  const contextRef = useRef<AudioContext | null>(null);
  const runningRef = useRef<Running | null>(null);
  const { frame, rate } = playback;
  const audible = buffer !== null && rate === 1;

  // The sound follows the picture: start, keep, or restart.
  useEffect(() => {
    if (!audible || !hasUserActivation()) {
      stop(runningRef);
      return;
    }
    const context = contextRef.current ?? (contextRef.current = new AudioContext());
    const running = runningRef.current;
    if (running && !mixOutOfSync(frame, running.startFrame, context.currentTime - running.startedAt, fps)) return;
    stop(runningRef);
    void context.resume();
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    source.start(0, mixOffsetSec(frame, fps));
    runningRef.current = { source, startFrame: frame, startedAt: context.currentTime };
  }, [audible, buffer, frame, fps]);

  // A different mix must never keep playing the old one.
  useEffect(() => () => stop(runningRef), [buffer]);

  useEffect(() => () => {
    stop(runningRef);
    void contextRef.current?.close();
    contextRef.current = null;
  }, []);
}

function stop(runningRef: { current: Running | null }): void {
  const running = runningRef.current;
  if (!running) return;
  runningRef.current = null;
  running.source.stop();
  running.source.disconnect();
}
