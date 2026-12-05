'use client';

/**
 * ADR-957 §3.21 Κ1β — the ACCESSIBLE scene lane: one box per scene (on the lane shell), the scene on screen selected,
 * a press seeks to the scene's start, and a ⧓ on every cut opens its transition. Read-only in time: trimming scenes is a
 * separate task (§3.21 ⏳). The filmstrip stays a pointer aid (`aria-hidden`); this lane carries the same cuts for
 * keyboard and screen-reader users.
 *
 * @module components/video-composer/transitions/SceneLane
 */

import { useCallback, useMemo } from 'react';

import { useTranslation } from '@/i18n/hooks/useTranslation';
import {
  frameTimeSec,
  locateTimelineTime,
  timelineDurationSec,
  timelineGeometry,
  timelineSceneSpans,
  type SceneTransition,
  type TimelineScene,
  type VideoTimeline,
} from '@/lib/media/video-composer';

import { TimelineLane } from '../lanes/TimelineLane';
import type { TimelineLaneItem } from '../lanes/timeline-lane-geometry';
import { SceneTransitionPopover } from './SceneTransitionPopover';

export interface SceneLaneProps {
  readonly timeline: VideoTimeline;
  /** The frame on screen — its scene is the selected box. */
  readonly frame: number;
  readonly onSeekFrame: (frame: number) => void;
  readonly onTransitionChange: (sceneId: string, transition: SceneTransition) => void;
  readonly onApplyToAll: (transition: SceneTransition) => void;
}

interface SceneItem extends TimelineLaneItem {
  readonly scene: TimelineScene;
  readonly number: number;
}

function useSceneItems(timeline: VideoTimeline): readonly SceneItem[] {
  const { t } = useTranslation('files-media');
  return useMemo(
    () => timelineSceneSpans(timeline).map((span, index) => ({
      id: span.scene.id,
      startSec: span.startSec,
      endSec: span.startSec + span.scene.durationSec,
      label: t('media.transitions.scene', { number: index + 1 }),
      scene: span.scene,
      number: index + 1,
    })),
    [timeline, t],
  );
}

export function SceneLane({ timeline, frame, onSeekFrame, onTransitionChange, onApplyToAll }: SceneLaneProps) {
  const { t } = useTranslation('files-media');
  const items = useSceneItems(timeline);
  const { fps } = timelineGeometry(timeline);
  const selectedId = locateTimelineTime(timeline, frameTimeSec(timeline, frame))?.scene.id ?? null;
  const onSelect = useCallback((item: SceneItem) => onSeekFrame(Math.round(item.startSec * fps)), [onSeekFrame, fps]);
  const renderBoundary = useCallback(({ before, after }: { readonly before: SceneItem; readonly after: SceneItem }) => (
    <SceneTransitionPopover
      previous={before.scene}
      scene={after.scene}
      fromNumber={before.number}
      toNumber={after.number}
      onChange={(transition) => onTransitionChange(after.id, transition)}
      onApplyToAll={onApplyToAll}
    />
  ), [onTransitionChange, onApplyToAll]);

  return (
    <TimelineLane<SceneItem>
      id="video-editor-scenes"
      label={t('media.transitions.lane')}
      durationSec={timelineDurationSec(timeline)}
      fps={fps}
      items={items}
      selectedId={selectedId}
      onSelect={onSelect}
      renderBoundary={renderBoundary}
    />
  );
}
