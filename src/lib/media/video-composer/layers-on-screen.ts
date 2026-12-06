/**
 * ADR-957 §3.26 — the ONE answer to «which layers are on screen at this instant, and where?»: every visible layer of
 * every scene on screen (two inside a scene transition), with its animated box placed by the scene's look (a scene
 * sliding or zooming in a transition moves its layers — ADR-957 §3.21). Frame fractions, bottom first (paint order).
 *
 * Asked by the safe-zone check (what goes under a platform's UI) and by the frame editor (what the pointer hits,
 * what a dragged box snaps to) — so a layer the editor can grab is exactly a layer the preflight can see.
 *
 * 🔑 ADR-957 §3.30 (Φ3): a TURNED layer is a turned rectangle, which a box cannot describe. Its `outline` (the turned
 *   corners, cut by a wipe with `clipPolygonByConvex2D`) is what it covers; its `box` is the UNturned placed box the
 *   gesture edits. Unturned layers keep the clipped box exactly as before, and their outline is its 4 corners.
 *
 * @module lib/media/video-composer/layers-on-screen
 */

import { degToRad } from '@/lib/geometry/angle';
import { clipPolygonByConvex2D } from '@/lib/geometry/planar-polygon-clip';
import { shoelaceArea } from '@/lib/geometry/planar-polygon';
import { layerAppearanceAt } from './layer-animation';
import type { PixelBox } from './paint-layers';
import { animatedBox } from './render-timeline-frame';
import { turnedBoxCorners, type FrameVector } from './rotated-box';
import { sceneBoxOnFrame, type SceneLook, type SceneOnScreen } from './scene-transition';
import type { TimelineBox, TimelineLayer } from './timeline-types';

/** The frame as a unit box: boxes come out in fractions of the frame. */
const UNIT_FRAME: PixelBox = { x: 0, y: 0, w: 1, h: 1 };

export interface LayerOnScreen {
  readonly layer: TimelineLayer;
  /** Where it is at the instant, in frame fractions: unturned ⇒ clipped by a wipe; turned ⇒ the unturned placed box. */
  readonly box: TimelineBox;
  /** Turn about the box centre, radians, clockwise on screen; 0 = unturned. */
  readonly rotation: number;
  /** What it covers on screen (frame fractions, ≥ 3 points): the box corners, turned and cut by a wipe. */
  readonly outline: readonly FrameVector[];
  readonly sceneId: string;
  readonly chapterIndex: number;
  readonly sceneIndex: number;
}

/** The corners of a box (nw · ne · se · sw). */
const cornersOf = (box: TimelineBox): FrameVector[] => turnedBoxCorners(box, 0, 1);

/** Where a layer box lands under the scene look: `null` when nothing of it is visible. */
function placeOnScreen(
  box: TimelineBox,
  rotation: number,
  look: SceneLook,
  aspect: number,
): Pick<LayerOnScreen, 'box' | 'outline'> | null {
  if (rotation === 0) {
    const clipped = sceneBoxOnFrame(box, look);
    return clipped ? { box: clipped, outline: cornersOf(clipped) } : null;
  }
  const placed = sceneBoxOnFrame(box, { ...look, clip: null });
  if (!placed) return null;
  const corners = turnedBoxCorners(placed, rotation, aspect);
  const outline = look.clip ? clipPolygonByConvex2D(corners, cornersOf(look.clip)) : corners;
  return outline.length >= 3 && shoelaceArea(outline) !== 0 ? { box: placed, outline } : null;
}

/**
 * The visible layers of one scene on screen, bottom first. A scene at zero opacity shows nothing. `aspect` = frame
 * width / height (`timelineGeometry`): a turn is a turn in pixels, not in fractions.
 */
export function sceneLayersOnScreen(on: SceneOnScreen, aspect: number): readonly LayerOnScreen[] {
  const { position, look: sceneLook } = on;
  if (sceneLook.opacity <= 0) return [];
  const { scene, chapterIndex, sceneIndex } = position;
  const found: LayerOnScreen[] = [];
  for (const layer of scene.layers) {
    const look = layerAppearanceAt(layer, position.localSec, scene.durationSec);
    if (!look || look.opacity <= 0) continue;
    const rotation = layer.rotation ? degToRad(layer.rotation) : 0;
    const placed = placeOnScreen(animatedBox(layer, look, UNIT_FRAME), rotation, sceneLook, aspect);
    if (placed) found.push({ layer, ...placed, rotation, sceneId: scene.id, chapterIndex, sceneIndex });
  }
  return found;
}
