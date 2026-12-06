/**
 * ADR-957 §3.31 — the cover picked by hand KEEPS ITS FRAME: it is stored with the scene it shows (that scene's basis)
 * and its place inside it, so a rebuilt source (a reordered gallery · the listing re-rendered when its QR arrives)
 * moves it WITH the photo, the way layer edits and transitions follow theirs (`scene-index.ts`).
 *
 * 🔑 A frame number alone is a POSITION: after a reorder it shows another photo — the silent misplacement Κ5 forbids.
 * 🔑 Scene transitions are centred on the cut (§3.21) and layer edits change no timing ⇒ inside ONE source the frame
 *   number never moves; only a rebuilt source re-places it.
 * 🔑 A cover whose photo is gone, or shown twice, is STALE: not applied (the cover is the best suggestion again), kept
 *   in the recipe, reported in the preflight, removed only by the person. A cover without a basis is never placed by
 *   position (`no-basis`).
 *
 * Pure.
 *
 * @module lib/media/video-composer/recipe/bind-poster
 */

import type { TimelineAssetSources } from '../load-timeline-assets';
import { frameTimeSec, locateTimelineTime, timelineFrameCount, timelineGeometry, timelineSceneSpans } from '../timeline-timing';
import type { VideoTimeline } from '../timeline-types';
import { sceneBasis, type SceneBasis } from './recipe-basis';
import { resolveScene, type TimelineIndex } from './scene-index';

/** The cover: a frame of the exported video (the image is made again from it) and what that frame shows. */
export interface VideoRecipePoster {
  readonly frame: number;
  /** The scene the frame is in, when picked. */
  readonly sceneId?: string;
  /** What that scene showed (its photo) — what the cover follows. */
  readonly scene?: SceneBasis;
  /** Frames from the start of that scene. */
  readonly offsetFrames?: number;
}

export type PosterPlacement = { readonly frame: number } | { readonly reason: 'no-basis' | 'scene-missing' | 'scene-ambiguous' };

/** First frame of a scene that starts at `startSec` — the same rounding both ways, so a picked frame round-trips exactly. */
const startFrame = (startSec: number, fps: number): number => Math.round(startSec * fps);

/** `frame` of `timeline`, recorded with the scene it shows and its place in it. */
export function anchorPoster(timeline: VideoTimeline, sources: TimelineAssetSources, frame: number): VideoRecipePoster {
  const at = locateTimelineTime(timeline, frameTimeSec(timeline, frame));
  if (at === null) return { frame };
  const offsetFrames = frame - startFrame(at.sceneStartSec, timelineGeometry(timeline).fps);
  return { frame, sceneId: at.scene.id, scene: sceneBasis(at.scene, sources), offsetFrames };
}

/** Where a stored cover lands in the timeline as it is now (`index` = that timeline, indexed). */
export function placePoster(index: TimelineIndex, timeline: VideoTimeline, poster: VideoRecipePoster): PosterPlacement {
  const { sceneId, scene, offsetFrames } = poster;
  if (sceneId === undefined || scene === undefined || offsetFrames === undefined) return { reason: 'no-basis' };
  const target = resolveScene(index, sceneId, scene);
  if ('reason' in target) return target;
  const span = timelineSceneSpans(timeline).find((candidate) => candidate.scene.id === target.sceneId);
  if (!span) return { reason: 'scene-missing' };
  const fps = timelineGeometry(timeline).fps;
  const first = startFrame(span.startSec, fps);
  const last = Math.min(
    Math.max(first, startFrame(span.startSec + span.scene.durationSec, fps) - 1),
    Math.max(0, timelineFrameCount(timeline) - 1),
  );
  return { frame: Math.min(Math.max(first + offsetFrames, first), last) };
}
