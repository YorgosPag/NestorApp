/** Shared test timelines for the video composer (ADR-957 Φ2). */

import {
  TIMELINE_SCHEMA_VERSION,
  type TimelineChapter,
  type TimelineLayer,
  type TimelineScene,
  type VideoTimeline,
} from '../timeline-types';

export function scene(id: string, durationSec: number, layers: readonly TimelineLayer[] = []): TimelineScene {
  return { id, durationSec, background: { kind: 'color', color: '#000000' }, layers };
}

export function chapter(id: string, scenes: readonly TimelineScene[]): TimelineChapter {
  return { id, title: `Chapter ${id}`, scenes };
}

export function timeline(chapters: readonly TimelineChapter[], profile: VideoTimeline['profile'] = 'reel'): VideoTimeline {
  return { schemaVersion: TIMELINE_SCHEMA_VERSION, profile, fontFamily: 'sans-serif', chapters };
}
