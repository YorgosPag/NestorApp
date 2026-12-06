/**
 * ADR-957 §3.31 — a gallery reel the way the builders write it: POSITIONAL scene ids (`photo-N`) and an asset map
 * (`TimelineAssetSources`) that says which photo each position shows. Reordering the gallery keeps the ids and moves
 * the photos — exactly the case a recipe bound by position would get wrong.
 *
 * By default every photo scene carries one IMAGE layer (`badge`): editing its box needs no text measuring, so React tests
 * can run the editor's real chain in jsdom (no canvas). A test that needs other layers (a caption per photo) passes them.
 */

import type { TimelineAssetSources } from '../load-timeline-assets';
import type { TimelineImageLayer, TimelineLayer, TimelineScene, VideoTimeline } from '../timeline-types';
import { chapter, scene, timeline } from './timeline-fixtures';

export const BADGE_ASSET = 'badge';
export const BADGE_URL = 'https://cdn/badge.png';

export const PHOTO_A = 'https://cdn/a.jpg';
export const PHOTO_B = 'https://cdn/b.jpg';
export const PHOTO_C = 'https://cdn/c.jpg';

function badge(): TimelineImageLayer {
  return { id: 'badge', kind: 'image', assetId: BADGE_ASSET, fit: 'contain', box: { x: 0.1, y: 0.1, w: 0.2, h: 0.1 } };
}

/** A photo scene the way the builders write it: positional id = asset id, the photo as its background. */
function photoScene(id: string, layers: readonly TimelineLayer[]): TimelineScene {
  return { id, durationSec: 3, background: { kind: 'image', assetId: id, fit: 'cover' }, layers };
}

export interface GalleryReel {
  readonly source: VideoTimeline;
  readonly sources: TimelineAssetSources;
}

/** The layers of the photo at `index` (gallery order). */
export type PhotoLayers = (index: number) => readonly TimelineLayer[];

const BADGE_ONLY: PhotoLayers = () => [badge()];

/** The reel of `photos` (URLs, in gallery order): intro · one scene per photo · closing. */
export function galleryReel(photos: readonly string[], layersOf: PhotoLayers = BADGE_ONLY): GalleryReel {
  const scenes = photos.map((_, i) => photoScene(`photo-${i + 1}`, layersOf(i)));
  const sources: TimelineAssetSources = {
    [BADGE_ASSET]: BADGE_URL,
    ...Object.fromEntries(photos.map((url, i) => [`photo-${i + 1}`, url])),
  };
  return { source: timeline([chapter('c', [scene('intro', 2), ...scenes, scene('closing', 2)])]), sources };
}

/** The scene id that shows `url` in `reel` (throws in a test that asks for a photo the reel does not have). */
export function sceneOf(reel: GalleryReel, url: string): string {
  const id = Object.keys(reel.sources).find((key) => reel.sources[key] === url && key !== BADGE_ASSET);
  if (!id) throw new Error(`no scene shows ${url}`);
  return id;
}
