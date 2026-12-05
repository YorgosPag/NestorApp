'use client';

/**
 * ADR-957 §3.20 — the ENGINE of the timeline player (clock · painter · keyboard), lifted out of
 * `TimelinePreviewPlayer` unchanged so that TWO surfaces can mount the same player:
 *   - the compact player (`TimelinePreviewPlayer`, the Reel dialog until §3.20 (δ));
 *   - the editor workspace (`editor/VideoEditorWorkspace`), where stage and transport live in different grid cells.
 *
 * 🔑 One engine, one painter (`renderTimelineFrame` via `useTimelineFramePainter`): both surfaces paint the same frame
 *   the MP4 export paints. Nothing here knows about layout.
 *
 * @module components/video-composer/use-timeline-player-engine
 */

import { useCallback, useEffect, useMemo, useRef, type KeyboardEvent } from 'react';

import { usePlaybackResolution } from '@/hooks/media/usePlaybackResolution';
import { useTimelineFramePainter } from '@/hooks/media/useTimelineFramePainter';
import { useTimelinePlayback, type TimelinePlayback } from '@/hooks/media/useTimelinePlayback';
import { prefersReducedMotion } from '@/lib/a11y/reduced-motion';
import {
  frameTimeSec,
  lastPlaybackFrame,
  playbackTiming,
  sceneCutFrames,
  type PlaybackTiming,
  type TimelineAssets,
  type VideoTimeline,
} from '@/lib/media/video-composer';

import { adjacentCutFrame, timelinePlayerCommand, type TimelinePlayerCommand } from './timeline-player-shortcuts';

export interface TimelinePlayerEngineInput {
  readonly timeline: VideoTimeline;
  readonly assets: TimelineAssets;
  readonly loop: boolean;
  readonly autoPlay: boolean;
  readonly suspended: boolean;
  /** Repaint the frame when it changes with nothing else changed — e.g. a font arrived (`useTimelineFonts().version`). */
  readonly repaintKey?: number;
}

/**
 * Clock + painter + keyboard of the player. The frame is painted by THE renderer (`renderTimelineFrame`) at the
 * playback resolution (§3.17): full when paused, possibly lower while playing — measured only while playing.
 */
export function useTimelinePlayerEngine(input: TimelinePlayerEngineInput) {
  const { timeline, assets, loop, autoPlay, suspended, repaintKey } = input;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const timing = useMemo(() => playbackTiming(timeline, loop), [timeline, loop]);
  const playback = useSuspendablePlayback(useTimelinePlayback(timing), suspended);
  useAutoPlay(playback.play, autoPlay, suspended);
  const playing = playback.rate !== null;
  const resolution = usePlaybackResolution(canvasRef, timeline, playing);
  useTimelineFramePainter(canvasRef, {
    timeline,
    timeSec: frameTimeSec(timeline, playback.frame),
    assets,
    scale: resolution.scale,
    onPainted: playing ? resolution.recordPaint : null,
    repaintKey,
  });
  const onKeyDown = usePlayerKeyboard(playback, timing, timeline);
  return { canvasRef, timing, playback, resolution, onKeyDown };
}

export type TimelinePlayerEngine = ReturnType<typeof useTimelinePlayerEngine>;

/**
 * ADR-957 §3.15 — the playback a SUSPENDED player exposes (e.g. while an MP4 is exporting): play and shuttle are
 * no-ops — not even one frame starts — and toggle can only pause what is already running. Pure, so the rule is
 * tested without a DOM (`__tests__/suspend-playback.test.ts`).
 */
export function suspendPlayback(playback: TimelinePlayback, suspended: boolean): TimelinePlayback {
  if (!suspended) return playback;
  const ignore = () => undefined;
  return { ...playback, play: ignore, shuttle: ignore, toggle: playback.rate === null ? ignore : playback.pause };
}

/** While `suspended`, anything still running when suspension began is stopped (safety net), then `suspendPlayback`. */
function useSuspendablePlayback(playback: TimelinePlayback, suspended: boolean): TimelinePlayback {
  const { rate, pause } = playback;
  useEffect(() => {
    if (suspended && rate !== null) pause();
  }, [suspended, rate, pause]);
  return useMemo(() => suspendPlayback(playback, suspended), [playback, suspended]);
}

/**
 * ADR-957 §3.17 — αυτόματη αναπαραγωγή, αποφασισμένη **μία** φορά στο mount: μόνο αν τη ζήτησε ο καλών, αν δεν
 * εξάγει, και αν ο άνθρωπος **δεν** έχει ζητήσει λιγότερη κίνηση (`prefersReducedMotion`, το SSoT του
 * `lib/a11y/reduced-motion`, διαβασμένο τη στιγμή της απόφασης). Μια μεταγενέστερη αλλαγή props δεν ξεκινά αναπαραγωγή.
 */
function useAutoPlay(play: () => void, autoPlay: boolean, suspended: boolean): void {
  const decided = useRef(false);
  useEffect(() => {
    if (decided.current) return;
    decided.current = true;
    if (autoPlay && !suspended && !prefersReducedMotion()) play();
  }, [autoPlay, suspended, play]);
}

function usePlayerKeyboard(playback: TimelinePlayback, timing: PlaybackTiming, timeline: VideoTimeline) {
  const cuts = useMemo(() => sceneCutFrames(timeline), [timeline]);
  return useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.defaultPrevented || isOwnActivation(event)) return;
      const command = timelinePlayerCommand(event, timing.fps);
      if (command === null) return;
      event.preventDefault();
      runCommand(command, playback, { lastFrame: lastPlaybackFrame(timing), cuts });
    },
    [playback, timing, cuts],
  );
}

/** Space/Enter on a focused button belongs to that button (its own click), never to the player. */
function isOwnActivation(event: KeyboardEvent<HTMLElement>): boolean {
  if (event.target === event.currentTarget) return false;
  const isActivationKey = event.key === ' ' || event.key === 'Enter';
  return isActivationKey && event.target instanceof HTMLButtonElement;
}

interface CommandContext {
  readonly lastFrame: number;
  /** Scene cuts, ascending (`sceneCutFrames`). */
  readonly cuts: readonly number[];
}

function runCommand(command: TimelinePlayerCommand, playback: TimelinePlayback, context: CommandContext): void {
  const { lastFrame, cuts } = context;
  switch (command.kind) {
    case 'toggle':
      return playback.toggle();
    case 'stop':
      return playback.pause();
    case 'shuttle':
      return playback.shuttle(command.direction);
    case 'step':
      return playback.stepFrames(command.frames);
    case 'seek':
      return playback.seekFrame(command.to === 'start' ? 0 : lastFrame);
    case 'cut':
      return playback.seekFrame(adjacentCutFrame(cuts, playback.frame, command.direction, lastFrame));
  }
}
