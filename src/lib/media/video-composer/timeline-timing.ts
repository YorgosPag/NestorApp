/**
 * ADR-957 Φ2 · Μ4 · Μ9.5 — time on a timeline: duration, frames, «which scene is on screen at t»,
 * chapter markers for YouTube descriptions.
 *
 * Pure functions of the timeline. No clock, no randomness ⇒ the same frame index always lands on the
 * same scene and local time, in the browser and on the server (ADR-957 §3 rule 2).
 *
 * @module lib/media/video-composer/timeline-timing
 */

import { VIDEO_OUTPUT_PROFILES } from '@/config/media-constants';
import type { TimelineChapter, TimelineScene, VideoTimeline } from './timeline-types';

export interface VideoFrameGeometry {
  readonly width: number;
  readonly height: number;
  readonly fps: number;
}

/** Frame size and rate of a timeline — always from its profile, never from the caller. */
export function timelineGeometry(timeline: VideoTimeline): VideoFrameGeometry {
  return VIDEO_OUTPUT_PROFILES[timeline.profile];
}

export function chapterDurationSec(chapter: TimelineChapter): number {
  return chapter.scenes.reduce((sum, scene) => sum + scene.durationSec, 0);
}

export function timelineDurationSec(timeline: VideoTimeline): number {
  return timeline.chapters.reduce((sum, chapter) => sum + chapterDurationSec(chapter), 0);
}

/** Number of frames of the encoded video (at least one). */
export function timelineFrameCount(timeline: VideoTimeline): number {
  const { fps } = timelineGeometry(timeline);
  return Math.max(1, Math.round(timelineDurationSec(timeline) * fps));
}

/** Time of frame `frameIndex`, in seconds from the start of the video. */
export function frameTimeSec(timeline: VideoTimeline, frameIndex: number): number {
  return frameIndex / timelineGeometry(timeline).fps;
}

export interface TimelinePosition {
  readonly chapterIndex: number;
  readonly sceneIndex: number;
  readonly scene: TimelineScene;
  /** Start of the scene in seconds from the start of the video. */
  readonly sceneStartSec: number;
  /** Seconds since the start of the scene (0 … scene duration). */
  readonly localSec: number;
}

/** A scene with its place on the video clock (ADR-957 §3.21). */
export interface TimelineSceneSpan {
  readonly chapterIndex: number;
  readonly sceneIndex: number;
  readonly scene: TimelineScene;
  /** Seconds from the start of the video. */
  readonly startSec: number;
}

/**
 * Every scene in play order with its start — the ONE place scene starts are summed. Scene transitions are
 * centred on the cut (handles model, ADR-957 §3.21) ⇒ they do not move any start.
 */
export function timelineSceneSpans(timeline: VideoTimeline): readonly TimelineSceneSpan[] {
  const spans: TimelineSceneSpan[] = [];
  let startSec = 0;
  timeline.chapters.forEach((chapter, chapterIndex) => {
    chapter.scenes.forEach((scene, sceneIndex) => {
      spans.push({ chapterIndex, sceneIndex, scene, startSec });
      startSec += scene.durationSec;
    });
  });
  return spans;
}

/**
 * The scene on screen at `timeSec`. Times before 0 clamp to the first scene, times at or past the end
 * to the last scene's final instant. `null` only for a timeline with no scene at all.
 */
export function locateTimelineTime(timeline: VideoTimeline, timeSec: number): TimelinePosition | null {
  const t = Math.max(0, timeSec);
  let start = 0;
  let last: TimelinePosition | null = null;
  for (let c = 0; c < timeline.chapters.length; c++) {
    const scenes = timeline.chapters[c].scenes;
    for (let s = 0; s < scenes.length; s++) {
      const scene = scenes[s];
      const end = start + scene.durationSec;
      if (t < end) return { chapterIndex: c, sceneIndex: s, scene, sceneStartSec: start, localSec: t - start };
      last = { chapterIndex: c, sceneIndex: s, scene, sceneStartSec: start, localSec: scene.durationSec };
      start = end;
    }
  }
  return last;
}

/**
 * ADR-957 §3.13 — the first frame of every scene after the first: where the picture cuts, i.e. the key frames
 * the encoder must place. Derived frame by frame from `locateTimelineTime` — the SAME answer the renderer gets —
 * so a cut can never fall one frame off what is painted (rounding of `startSec × fps` is not trusted).
 */
export function sceneCutFrames(timeline: VideoTimeline): readonly number[] {
  const cuts: number[] = [];
  let previous: TimelinePosition | null = null;
  const frameCount = timelineFrameCount(timeline);
  for (let i = 0; i < frameCount; i++) {
    const position = locateTimelineTime(timeline, frameTimeSec(timeline, i));
    const changed =
      previous !== null &&
      position !== null &&
      (position.chapterIndex !== previous.chapterIndex || position.sceneIndex !== previous.sceneIndex);
    if (changed) cuts.push(i);
    previous = position;
  }
  return cuts;
}

export interface ChapterMarker {
  readonly title: string;
  readonly startSec: number;
}

/** Start of every chapter — the source of the YouTube chapter list (ADR-957 Μ9.5). */
export function timelineChapterMarkers(timeline: VideoTimeline): readonly ChapterMarker[] {
  let start = 0;
  return timeline.chapters.map((chapter) => {
    const marker = { title: chapter.title, startSec: start };
    start += chapterDurationSec(chapter);
    return marker;
  });
}

/** `m:ss`, or `h:mm:ss` from one hour on — the timestamp form of a video description. */
export function formatChapterTimestamp(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** `0:00 Title` lines, one per chapter, ready for a description. */
export function chapterDescriptionLines(timeline: VideoTimeline): readonly string[] {
  return timelineChapterMarkers(timeline).map((m) => `${formatChapterTimestamp(m.startSec)} ${m.title}`);
}
