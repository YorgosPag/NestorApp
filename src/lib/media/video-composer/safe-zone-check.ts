/**
 * ADR-957 §3.12 · ADR-956 Δ36 — «which layer goes under which platform's UI, and WHEN?»
 *
 * Editors (Adobe Express, Kapwing; Premiere/CapCut only via imported PNGs) draw the zone and leave the looking
 * to the human. The composer knows where every layer is at every frame, so it ANSWERS instead: per layer, per
 * platform, the time spans in which the layer's box overlaps an area the platform UI covers.
 *
 * - Sampled at the video's own frames, with the SAME `animatedBox` the renderer paints with — a slide-in that
 *   crosses a zone for 0.3 s is reported for those 0.3 s, not missed and not over-reported.
 * - A layer whose resting box covers the whole frame is a backdrop (full-bleed photo, colour plate): it is
 *   MEANT to run under the UI and is not reported.
 * - A zone defined for another aspect (9:16 zones on a 16:9 video) does not apply.
 * - Warnings only (Δ36): nothing is cropped or moved.
 *
 * @module lib/media/video-composer/safe-zone-check
 */

import {
  VIDEO_PLATFORM_SPECS,
  type PlatformBox,
  type PlatformSafeZone,
  type VideoPlatformId,
} from '@/config/video-platform-specs';
import { layerAppearanceAt } from './layer-animation';
import { animatedBox } from './render-timeline-frame';
import { frameCompositionAt, sceneBoxOnFrame, type SceneOnScreen } from './scene-transition';
import { frameTimeSec, timelineDurationSec, timelineFrameCount, timelineGeometry } from './timeline-timing';
import type { TimelineLayer, VideoTimeline } from './timeline-types';

export interface SafeZoneIssue {
  readonly platform: VideoPlatformId;
  readonly chapterIndex: number;
  readonly sceneIndex: number;
  readonly sceneId: string;
  readonly layerId: string;
  /** Seconds from the start of the video. */
  readonly fromSec: number;
  readonly toSec: number;
}

/** Overlap below this (fraction of the frame) is a shared edge, not an intrusion. */
const OVERLAP_EPSILON = 1e-6;
/** Aspect mismatch tolerated when deciding whether a zone applies (9:16 = 0.5625). */
const ASPECT_TOLERANCE = 0.01;
const UNIT_FRAME = { x: 0, y: 0, w: 1, h: 1 } as const;

/** Every area the platform UI may cover, as boxes: the four edge bands plus the extra areas. */
export function safeZoneCoveredBoxes(zone: PlatformSafeZone): readonly PlatformBox[] {
  const { top, bottom, left, right } = zone.margins;
  const bands: PlatformBox[] = [
    { x: 0, y: 0, w: 1, h: top },
    { x: 0, y: 1 - bottom, w: 1, h: bottom },
    { x: 0, y: 0, w: left, h: 1 },
    { x: 1 - right, y: 0, w: right, h: 1 },
  ];
  return [...bands.filter((b) => b.w > 0 && b.h > 0), ...zone.extraCovered];
}

/** Does this platform's zone apply to the timeline's frame aspect? */
export function safeZoneApplies(zone: PlatformSafeZone, timeline: VideoTimeline): boolean {
  const { width, height } = timelineGeometry(timeline);
  return Math.abs(width / height - zone.aspect.w / zone.aspect.h) <= ASPECT_TOLERANCE;
}

function overlaps(a: PlatformBox, b: PlatformBox): boolean {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > OVERLAP_EPSILON && h > OVERLAP_EPSILON;
}

function isBackdrop(layer: TimelineLayer): boolean {
  const { x, y, w, h } = layer.box;
  return x <= 0 && y <= 0 && x + w >= 1 && y + h >= 1;
}

interface Hit {
  readonly platform: VideoPlatformId;
  readonly layerId: string;
  /** `chapterIndex:sceneIndex` — a layer id is unique only inside its scene. */
  readonly key: string;
  readonly sceneId: string;
  readonly chapterIndex: number;
  readonly sceneIndex: number;
}

/** A layer that intrudes into a platform's covered area at one instant, with its box there (frame fractions). */
interface SafeZoneIntrusion {
  readonly layerId: string;
  readonly box: PlatformBox;
}

/**
 * The ONE intrusion test: every visible, non-backdrop layer of a scene on screen, with its animated box placed by
 * the scene's look (ADR-957 §3.21 — a scene sliding or zooming in a transition moves its layers), tested against
 * each zone. Both the time-span report (`safeZoneIssues`) and the «now» answer (`safeZoneIntrusionsAt`) go through
 * here — a layer cannot be reported by one and missed by the other.
 */
function forEachIntrusion(
  on: SceneOnScreen,
  zones: ReadonlyMap<VideoPlatformId, readonly PlatformBox[]>,
  visit: (platform: VideoPlatformId, intrusion: SafeZoneIntrusion) => void,
): void {
  const { position, look: sceneLook } = on;
  if (sceneLook.opacity <= 0) return;
  for (const layer of position.scene.layers) {
    if (isBackdrop(layer)) continue;
    const look = layerAppearanceAt(layer, position.localSec, position.scene.durationSec);
    if (!look || look.opacity <= 0) continue;
    const box = sceneBoxOnFrame(animatedBox(layer, look, UNIT_FRAME), sceneLook);
    if (!box) continue;
    for (const [platform, covered] of zones) {
      if (covered.some((c) => overlaps(box, c))) visit(platform, { layerId: layer.id, box });
    }
  }
}

/** Platform × layer pairs that intrude at frame `i` — in every scene on screen (two inside a transition). */
function hitsAtFrame(
  timeline: VideoTimeline,
  i: number,
  zones: ReadonlyMap<VideoPlatformId, readonly PlatformBox[]>,
): readonly Hit[] {
  const hits: Hit[] = [];
  for (const on of frameCompositionAt(timeline, frameTimeSec(timeline, i))?.scenes ?? []) {
    const { chapterIndex, sceneIndex, scene } = on.position;
    const key = `${chapterIndex}:${sceneIndex}`;
    forEachIntrusion(on, zones, (platform, { layerId }) =>
      hits.push({ platform, layerId, key, sceneId: scene.id, chapterIndex, sceneIndex }));
  }
  return hits;
}

function applicableZones(
  timeline: VideoTimeline,
  platforms: readonly VideoPlatformId[],
): ReadonlyMap<VideoPlatformId, readonly PlatformBox[]> {
  const zones = new Map<VideoPlatformId, readonly PlatformBox[]>();
  for (const platform of platforms) {
    const zone = VIDEO_PLATFORM_SPECS[platform].safeZone;
    if (safeZoneApplies(zone, timeline)) zones.set(platform, safeZoneCoveredBoxes(zone));
  }
  return zones;
}

/**
 * Layers that go under the UI of any of `platforms`, as merged time spans (consecutive frames = one issue).
 * Ordered by start time.
 */
export function safeZoneIssues(timeline: VideoTimeline, platforms: readonly VideoPlatformId[]): readonly SafeZoneIssue[] {
  const zones = applicableZones(timeline, platforms);
  if (zones.size === 0) return [];
  const { fps } = timelineGeometry(timeline);
  const end = timelineDurationSec(timeline);
  const open = new Map<string, { issue: SafeZoneIssue; lastFrame: number }>();
  const done: SafeZoneIssue[] = [];
  const frames = timelineFrameCount(timeline);
  for (let i = 0; i < frames; i++) {
    for (const hit of hitsAtFrame(timeline, i, zones)) {
      const runKey = `${hit.platform}|${hit.key}|${hit.layerId}`;
      const run = open.get(runKey);
      const toSec = Math.min(end, (i + 1) / fps);
      if (run && run.lastFrame === i - 1) {
        open.set(runKey, { issue: { ...run.issue, toSec }, lastFrame: i });
        continue;
      }
      if (run) done.push(run.issue);
      const { chapterIndex, sceneIndex, sceneId } = hit;
      const issue = { platform: hit.platform, chapterIndex, sceneIndex, sceneId, layerId: hit.layerId, fromSec: i / fps, toSec };
      open.set(runKey, { issue, lastFrame: i });
    }
  }
  for (const run of open.values()) done.push(run.issue);
  return done.sort((a, b) => a.fromSec - b.fromSec);
}

/**
 * ADR-957 §3.16 — the layers under `platform`'s UI at `timeSec`, with where they are at that instant: what the
 * preview outlines on the frame on screen. Empty when the zone does not apply to the timeline's aspect.
 */
export function safeZoneIntrusionsAt(
  timeline: VideoTimeline,
  timeSec: number,
  platform: VideoPlatformId,
): readonly SafeZoneIntrusion[] {
  const zones = applicableZones(timeline, [platform]);
  if (zones.size === 0) return [];
  const found: SafeZoneIntrusion[] = [];
  for (const on of frameCompositionAt(timeline, timeSec)?.scenes ?? []) {
    forEachIntrusion(on, zones, (_platform, intrusion) => found.push(intrusion));
  }
  return found;
}
