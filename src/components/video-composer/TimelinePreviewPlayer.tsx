'use client';

/**
 * ADR-957 · Δ20α — the PREVIEW PLAYER of a timeline: what you see is what you download.
 *
 * 🔑 **One painter**: every frame is painted by `renderTimelineFrame` — the SAME function the MP4 export calls. There
 *   is no second «preview renderer» that could drift from the export (CapCut / Canva preview a separate DOM layer and
 *   the export can differ; here it cannot).
 * 🔑 **Physical resolution**: the canvas has the profile's real pixel size (1080×1920 for a reel) and CSS scales it
 *   down; its `width`/`height` attributes give it its intrinsic aspect ratio, so no inline size is needed.
 * 🔑 **The playhead is a frame, not a time**: the clock (`useTimelinePlayback`) counts frames, the scrubber snaps to
 *   one frame (`stepSec = 1 / fps`), and the readout shows the frame number — an editor can land on the exact frame
 *   that will be the cover or the cut.
 * 🔑 **Keyboard** (`timeline-player-shortcuts`): the region takes focus; keys a focused child already handled (the
 *   slider's arrows, a button's Space) are left alone (`defaultPrevented` / own activation).
 *
 * The caller loads the assets (`loadTimelineAssets`) and checks them (`missingTimelineAssets`) before mounting.
 *
 * @module components/video-composer/TimelinePreviewPlayer
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type KeyboardEvent, type RefObject } from 'react';

import { TimelineScrubber, type TimelineScrubberMarker } from '@/components/ui/media/timeline-scrubber';
import { useTimelinePlayback, type TimelinePlayback } from '@/hooks/media/useTimelinePlayback';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { formatMediaClock } from '@/lib/media/media-clock';
import {
  frameTimeSec,
  lastPlaybackFrame,
  locateTimelineTime,
  playbackTiming,
  renderTimelineFrame,
  sceneCutFrames,
  timelineChapterMarkers,
  timelineGeometry,
  type PlaybackTiming,
  type TimelineAssets,
  type VideoTimeline,
} from '@/lib/media/video-composer';

import { TimelinePlayerControls } from './TimelinePlayerControls';
import { timelinePlayerCommand, type TimelinePlayerCommand } from './timeline-player-shortcuts';

export interface TimelinePreviewPlayerProps {
  readonly timeline: VideoTimeline;
  readonly assets: TimelineAssets;
  /** Start over at the end. Absent ⇒ `false` (an editor reviews the end frame; social feeds loop). */
  readonly loop?: boolean;
  /**
   * Ο player μένει σε παύση όσο είναι `true` — π.χ. όσο εξάγεται MP4 (ADR-957 §3.15), ώστε ο βρόχος rAF να μη
   * μοιράζεται το CPU με τον κωδικοποιητή. Αναπαραγωγή που ξεκινά στο μεταξύ σταματά αμέσως.
   */
  readonly suspended?: boolean;
}

export function TimelinePreviewPlayer({ timeline, assets, loop = false, suspended = false }: TimelinePreviewPlayerProps) {
  const { t } = useTranslation('files-media');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const geometry = timelineGeometry(timeline);
  const timing = useMemo(() => playbackTiming(timeline, loop), [timeline, loop]);
  const playback = useTimelinePlayback(timing);
  usePauseWhileSuspended(playback, suspended);
  useFramePainter(canvasRef, timeline, frameTimeSec(timeline, playback.frame), assets);
  const onKeyDown = usePlayerKeyboard(playback, timing);

  return (
    <section
      aria-label={t('media.timelinePlayer.region')}
      aria-roledescription={t('media.timelinePlayer.roleDescription')}
      aria-busy={suspended}
      // Η περιοχή παίρνει εστίαση ώστε τα πλήκτρα να δουλεύουν χωρίς να έχει εστιαστεί κάποιο κουμπί πρώτα.
      tabIndex={0}
      onKeyDown={onKeyDown}
      className="flex flex-col gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <figure className="m-0 flex justify-center rounded-md bg-muted p-2">
        <canvas
          ref={canvasRef}
          width={geometry.width}
          height={geometry.height}
          role="img"
          aria-label={t('media.timelinePlayer.canvas')}
          className="block h-auto max-h-[70vh] w-auto max-w-full rounded-sm shadow-sm"
        />
      </figure>
      <PreviewScrubber timeline={timeline} timing={timing} playback={playback} />
      <TimelinePlayerControls
        frame={playback.frame}
        frameCount={timing.frameCount}
        fps={timing.fps}
        rate={playback.rate}
        onToggle={playback.toggle}
        onStep={playback.stepFrames}
        onSeekEdge={(to) => playback.seekFrame(to === 'start' ? 0 : lastPlaybackFrame(timing))}
      />
    </section>
  );
}

interface PreviewScrubberProps {
  readonly timeline: VideoTimeline;
  readonly timing: PlaybackTiming;
  readonly playback: TimelinePlayback;
}

/** The shared scrubber, snapped to one frame, with scene/chapter marks and a spoken position. */
function PreviewScrubber({ timeline, timing, playback }: PreviewScrubberProps) {
  const { t } = useTranslation('files-media');
  const markers = useTimelineMarkers(timeline);
  const timeSec = frameTimeSec(timeline, playback.frame);
  const durationSec = timing.frameCount / timing.fps;
  const valueText = usePositionText(timeline, timeSec, durationSec);
  const { seekFrame } = playback;
  const onScrub = useCallback((sec: number) => seekFrame(Math.round(sec * timing.fps)), [seekFrame, timing.fps]);
  return (
    <TimelineScrubber
      valueSec={timeSec}
      durationSec={durationSec}
      onChange={onScrub}
      markers={markers}
      ariaLabel={t('media.timelinePlayer.scrubber')}
      formatValue={formatMediaClock}
      valueText={valueText}
      readout="hidden"
      stepSec={1 / timing.fps}
    />
  );
}

/** Paints the frame at `timeSec` with THE renderer (`renderTimelineFrame`) — before the browser shows the commit. */
function useFramePainter(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  timeline: VideoTimeline,
  timeSec: number,
  assets: TimelineAssets,
): void {
  useLayoutEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    renderTimelineFrame(ctx, timeline, timeSec, timelineGeometry(timeline), assets);
  }, [canvasRef, timeline, timeSec, assets]);
}

/** Όσο `suspended`, κάθε αναπαραγωγή (κουμπί, πλήκτρο, shuttle) σταματά — το καρέ μένει όπου ήταν. */
function usePauseWhileSuspended(playback: TimelinePlayback, suspended: boolean): void {
  const { rate, pause } = playback;
  useEffect(() => {
    if (suspended && rate !== null) pause();
  }, [suspended, rate, pause]);
}

function usePlayerKeyboard(playback: TimelinePlayback, timing: PlaybackTiming) {
  return useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.defaultPrevented || isOwnActivation(event)) return;
      const command = timelinePlayerCommand(event, timing.fps);
      if (command === null) return;
      event.preventDefault();
      runCommand(command, playback, lastPlaybackFrame(timing));
    },
    [playback, timing],
  );
}

/** What a screen reader hears for the playhead: «0:05 of 0:16, Exterior» — time AND chapter (W3C APG slider). */
function usePositionText(timeline: VideoTimeline, timeSec: number, durationSec: number): string {
  const { t } = useTranslation('files-media');
  const chapterIndex = locateTimelineTime(timeline, timeSec)?.chapterIndex ?? 0;
  return t('media.timelinePlayer.position', {
    time: formatMediaClock(timeSec),
    duration: formatMediaClock(durationSec),
    chapter: timeline.chapters[chapterIndex]?.title ?? '',
  });
}

/** Scene cuts (thin ticks) + chapter starts (labelled ticks) — both from the composer's own timing answers. */
function useTimelineMarkers(timeline: VideoTimeline): readonly TimelineScrubberMarker[] {
  return useMemo(() => {
    const fps = timelineGeometry(timeline).fps;
    const chapters = timelineChapterMarkers(timeline);
    const chapterStarts = new Set(chapters.map((c) => Math.round(c.startSec * fps)));
    const cuts = sceneCutFrames(timeline)
      .filter((frame) => !chapterStarts.has(frame))
      .map((frame): TimelineScrubberMarker => ({ timeSec: frame / fps, tone: 'cut' }));
    const starts = chapters.map((c): TimelineScrubberMarker => ({ timeSec: c.startSec, tone: 'chapter', label: c.title }));
    return [...cuts, ...starts];
  }, [timeline]);
}

/** Space/Enter on a focused button belongs to that button (its own click), never to the player. */
function isOwnActivation(event: KeyboardEvent<HTMLElement>): boolean {
  if (event.target === event.currentTarget) return false;
  const isActivationKey = event.key === ' ' || event.key === 'Enter';
  return isActivationKey && event.target instanceof HTMLButtonElement;
}

function runCommand(command: TimelinePlayerCommand, playback: TimelinePlayback, lastFrame: number): void {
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
  }
}
