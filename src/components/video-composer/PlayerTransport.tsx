'use client';

/**
 * ADR-957 §3.20 — the TRANSPORT of the timeline player: frame-snapped scrubber · filmstrip · controls (with the
 * playback-resolution choice). Lifted out of `TimelinePreviewPlayer` unchanged, so the editor workspace can put it in
 * its own grid row under the stage while the compact player keeps stacking it.
 *
 * It renders a fragment: the caller's container (the player's keyboard region) owns the layout and the keys.
 *
 * @module components/video-composer/PlayerTransport
 */

import { useCallback, useMemo } from 'react';

import { TimelineScrubber, type TimelineScrubberMarker } from '@/components/ui/media/timeline-scrubber';
import type { PlaybackResolution } from '@/hooks/media/usePlaybackResolution';
import type { TimelinePlayback } from '@/hooks/media/useTimelinePlayback';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { formatMediaClock } from '@/lib/media/media-clock';
import {
  frameTimeSec,
  lastPlaybackFrame,
  locateTimelineTime,
  sceneCutFrames,
  timelineChapterMarkers,
  timelineGeometry,
  type PlaybackTiming,
  type TimelineAssets,
  type VideoTimeline,
} from '@/lib/media/video-composer';

import { PlaybackResolutionSelect } from './PlaybackResolutionSelect';
import { TimelineFilmstrip } from './TimelineFilmstrip';
import { TimelinePlayerControls } from './TimelinePlayerControls';

export interface PlayerTransportProps {
  readonly timeline: VideoTimeline;
  readonly assets: TimelineAssets;
  readonly timing: PlaybackTiming;
  readonly playback: TimelinePlayback;
  readonly suspended: boolean;
  readonly resolution: PlaybackResolution;
}

export function PlayerTransport({ timeline, assets, timing, playback, suspended, resolution }: PlayerTransportProps) {
  return (
    <>
      <PreviewScrubber timeline={timeline} timing={timing} playback={playback} />
      <TimelineFilmstrip timeline={timeline} assets={assets} frame={playback.frame} onSeekFrame={playback.seekFrame} />
      <PlayerControlsBar timing={timing} playback={playback} suspended={suspended} resolution={resolution} />
    </>
  );
}

interface PlayerControlsBarProps {
  readonly timing: PlaybackTiming;
  readonly playback: TimelinePlayback;
  readonly suspended: boolean;
  readonly resolution: PlaybackResolution;
}

function PlayerControlsBar({ timing, playback, suspended, resolution }: PlayerControlsBarProps) {
  return (
    <TimelinePlayerControls
      frame={playback.frame}
      frameCount={timing.frameCount}
      fps={timing.fps}
      rate={playback.rate}
      playDisabled={suspended}
      onToggle={playback.toggle}
      onStep={playback.stepFrames}
      onSeekEdge={(to) => playback.seekFrame(to === 'start' ? 0 : lastPlaybackFrame(timing))}
      trailing={<PlaybackResolutionSelect resolution={resolution} />}
    />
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
