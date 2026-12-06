/**
 * ADR-957 Κ5 — WHERE a scene basis lives in the timeline as it is now: the ONE scene lookup every binding asks (layer
 * edits · scene transitions · the cover), so «follows its photo» means the same thing for all of them.
 *
 *   1. the scene at the stored id still shows the same thing ⇒ it stays where it was;
 *   2. otherwise, EXACTLY ONE scene shows it ⇒ it FOLLOWS that scene (a reordered gallery);
 *   3. none, or several (the same photo twice: no honest choice) ⇒ `scene-missing` / `scene-ambiguous`.
 *
 * Pure.
 *
 * @module lib/media/video-composer/recipe/scene-index
 */

import type { TimelineAssetSources } from '../load-timeline-assets';
import type { TimelineScene, VideoTimeline } from '../timeline-types';
import { sceneBasis, type SceneBasis } from './recipe-basis';

export interface TimelineIndex {
  readonly scenes: ReadonlyMap<string, TimelineScene>;
  readonly byBasis: ReadonlyMap<SceneBasis, readonly string[]>;
  readonly sources: TimelineAssetSources;
}

export function indexTimeline(timeline: VideoTimeline, sources: TimelineAssetSources): TimelineIndex {
  const scenes = new Map<string, TimelineScene>();
  const byBasis = new Map<SceneBasis, string[]>();
  for (const scene of timeline.chapters.flatMap((chapter) => chapter.scenes)) {
    scenes.set(scene.id, scene);
    const basis = sceneBasis(scene, sources);
    byBasis.set(basis, [...(byBasis.get(basis) ?? []), scene.id]);
  }
  return { scenes, byBasis, sources };
}

export type SceneTarget = { readonly sceneId: string } | { readonly reason: 'scene-missing' | 'scene-ambiguous' };

/** Where a scene basis lives now: in place, else the ONE scene that shows it. */
export function resolveScene(index: TimelineIndex, storedId: string, basis: SceneBasis): SceneTarget {
  const inPlace = index.scenes.get(storedId);
  if (inPlace && sceneBasis(inPlace, index.sources) === basis) return { sceneId: storedId };
  const holders = index.byBasis.get(basis) ?? [];
  if (holders.length === 1) return { sceneId: holders[0] };
  return { reason: holders.length === 0 ? 'scene-missing' : 'scene-ambiguous' };
}
