/**
 * ADR-957 §3.26 — the ONE answer to «which layers are on screen at this instant, and where?»: every visible layer of
 * every scene on screen (two inside a scene transition), with its animated box placed by the scene's look (a scene
 * sliding or zooming in a transition moves its layers — ADR-957 §3.21). Frame fractions, bottom first (paint order).
 *
 * Asked by the safe-zone check (what goes under a platform's UI) and by the frame editor (what the pointer hits,
 * what a dragged box snaps to) — so a layer the editor can grab is exactly a layer the preflight can see.
 *
 * @module lib/media/video-composer/layers-on-screen
 */

import { layerAppearanceAt } from './layer-animation';
import type { PixelBox } from './paint-layers';
import { animatedBox } from './render-timeline-frame';
import { sceneBoxOnFrame, type SceneOnScreen } from './scene-transition';
import type { TimelineBox, TimelineLayer } from './timeline-types';

/** The frame as a unit box: boxes come out in fractions of the frame. */
const UNIT_FRAME: PixelBox = { x: 0, y: 0, w: 1, h: 1 };

export interface LayerOnScreen {
  readonly layer: TimelineLayer;
  /** Where it is at the instant, in frame fractions (clipped by a wipe). */
  readonly box: TimelineBox;
  readonly sceneId: string;
  readonly chapterIndex: number;
  readonly sceneIndex: number;
}

/** The visible layers of one scene on screen, bottom first. A scene at zero opacity shows nothing. */
export function sceneLayersOnScreen(on: SceneOnScreen): readonly LayerOnScreen[] {
  const { position, look: sceneLook } = on;
  if (sceneLook.opacity <= 0) return [];
  const { scene, chapterIndex, sceneIndex } = position;
  const found: LayerOnScreen[] = [];
  for (const layer of scene.layers) {
    const look = layerAppearanceAt(layer, position.localSec, scene.durationSec);
    if (!look || look.opacity <= 0) continue;
    const box = sceneBoxOnFrame(animatedBox(layer, look, UNIT_FRAME), sceneLook);
    if (box) found.push({ layer, box, sceneId: scene.id, chapterIndex, sceneIndex });
  }
  return found;
}
