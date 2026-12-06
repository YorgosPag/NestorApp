/**
 * ADR-957 §3.30 (Φ3 Κ3) — turned layers on screen: the outline is the turned rectangle (in the square space), a wipe
 * cuts it as a polygon, and the pointer hits what is SEEN — not the bounding box.
 */

import { pointInPolygon } from '@/lib/geometry/planar-polygon';
import { hitTestLayer } from '../frame-box-edit';
import { sceneLayersOnScreen } from '../layers-on-screen';
import { turnedBoxCorners } from '../rotated-box';
import type { SceneLook, SceneOnScreen } from '../scene-transition';
import type { TimelineRectLayer, TimelineScene } from '../timeline-types';
import { chapter, scene, timeline } from './timeline-fixtures';

const REEL_ASPECT = 720 / 1280;
const plate = (rotation?: number): TimelineRectLayer => ({
  id: 'p', kind: 'rect', fill: '#fff', box: { x: 0.3, y: 0.4, w: 0.4, h: 0.2 }, ...(rotation === undefined ? {} : { rotation }),
});
const REST: SceneLook = { opacity: 1, dx: 0, dy: 0, scale: 1, clip: null };

function onScreen(layer: TimelineRectLayer, look: SceneLook = REST): SceneOnScreen {
  const s: TimelineScene = scene('s', 2, [layer]);
  return { position: { chapterIndex: 0, sceneIndex: 0, scene: s, sceneStartSec: 0, localSec: 1 }, look };
}

describe('sceneLayersOnScreen — turned layers', () => {
  it('unturned: the same box as before, rotation 0, outline = its 4 corners', () => {
    const [on] = sceneLayersOnScreen(onScreen(plate()), REEL_ASPECT);
    expect(on.box).toEqual(plate().box);
    expect(on.rotation).toBe(0);
    expect(on.outline).toEqual(turnedBoxCorners(plate().box, 0, 1));
  });

  it('turned: the unturned box stays (the gesture edits it), the outline is the turned rectangle in the square space', () => {
    const [on] = sceneLayersOnScreen(onScreen(plate(30)), REEL_ASPECT);
    expect(on.box).toEqual(plate().box);
    expect(on.rotation).toBeCloseTo(Math.PI / 6, 12);
    expect(on.outline).toEqual(turnedBoxCorners(plate().box, Math.PI / 6, REEL_ASPECT));
  });

  it('a wipe cuts the turned outline as a polygon; a wipe that hides it all drops the layer', () => {
    const leftHalf: SceneLook = { ...REST, clip: { x: 0, y: 0, w: 0.5, h: 1 } };
    const [cut] = sceneLayersOnScreen(onScreen(plate(30), leftHalf), REEL_ASPECT);
    expect(cut.outline.every((p) => p.x <= 0.5 + 1e-12)).toBe(true);
    expect(cut.outline.length).toBeGreaterThanOrEqual(3);
    const nothing: SceneLook = { ...REST, clip: { x: 0.95, y: 0, w: 0.05, h: 0.05 } };
    expect(sceneLayersOnScreen(onScreen(plate(30), nothing), REEL_ASPECT)).toEqual([]);
  });
});

describe('hitTestLayer — a turned layer is hit on what is SEEN', () => {
  const tl = timeline([chapter('c', [scene('s', 2, [plate(45)])])]);
  const [on] = sceneLayersOnScreen(onScreen(plate(45)), REEL_ASPECT);

  it('the centre hits; a corner of the unturned box that the turn left empty does not', () => {
    expect(hitTestLayer(tl, 1, { x: 0.5, y: 0.5 })?.layer.id).toBe('p');
    const emptyCorner = { x: 0.3 + 0.005, y: 0.4 + 0.005 };
    expect(pointInPolygon(emptyCorner, on.outline)).toBe(false);
    expect(hitTestLayer(tl, 1, emptyCorner)).toBeNull();
  });

  it('a point of the turned shape OUTSIDE the unturned box is hit', () => {
    const tip = on.outline.reduce((best, p) => (p.y < best.y ? p : best));
    const inside = { x: tip.x + (0.5 - tip.x) * 0.05, y: tip.y + (0.5 - tip.y) * 0.05 };
    expect(inside.y).toBeLessThan(0.4);
    expect(hitTestLayer(tl, 1, inside)?.layer.id).toBe('p');
  });
});
