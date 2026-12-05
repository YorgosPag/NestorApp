/**
 * ADR-957 §3.16 · ADR-956 §4.2 — «which frames are worth offering as the cover?»
 *
 * YouTube scores sampled frames with a learned quality model and offers the best three (Google Research 2015);
 * it has only pixels, so it must guess whether a frame is mid-fade or mid-slide. The composer KNOWS: it asks the
 * SAME `layerAppearanceAt` the renderer paints with.
 *
 * 1. **Structure** (`coverCandidateFrames`, pure): per scene, the frames where every visible layer is AT REST
 *    (no fade, slide or scale in progress); among those, the run that shows the MOST layers (a caption that has
 *    not appeared yet is missing content), then the longest; its middle frame is the scene's candidate. A scene
 *    that never settles offers its middle frame. Frames inside a scene transition (two scenes half-way, ADR-957
 *    §3.21) are never at rest.
 * 2. **Pixels** (`rankCoverCandidates`, pure over scores the caller measured): bright before dark (`isDarkFrame`,
 *    the rule of `video-poster-frame`), then sharper first (`laplacianVariance` — sharpness is what correlates
 *    with chosen thumbnails, arXiv 1609.01388). All dark ⇒ still offered: the video IS dark.
 *
 * @module lib/media/video-composer/cover-frame-candidates
 */

import { layerAppearanceAt } from './layer-animation';
import { isInSceneTransition } from './scene-transition';
import { frameTimeSec, locateTimelineTime, timelineFrameCount, type TimelinePosition } from './timeline-timing';
import type { VideoTimeline } from './timeline-types';

/** How many covers YouTube Shorts suggests on desktop — and how many we offer. */
export const COVER_SUGGESTION_COUNT = 3;

interface CoverCandidate {
  readonly frame: number;
  readonly chapterIndex: number;
  readonly sceneIndex: number;
  readonly sceneId: string;
}

export interface ScoredCoverCandidate extends CoverCandidate {
  readonly dark: boolean;
  readonly sharpness: number;
}

/**
 * Visible layers at this instant, or `null` when any of them is still moving. THE rule of «a frame at rest» — the
 * cover candidates and the filmstrip (`filmstrip-frames`, ADR-957 §3.17) both ask it, so they never disagree.
 */
export function settledLayerCount(position: TimelinePosition): number | null {
  let visible = 0;
  for (const layer of position.scene.layers) {
    const look = layerAppearanceAt(layer, position.localSec, position.scene.durationSec);
    if (!look) continue;
    if (look.opacity !== 1 || look.dx !== 0 || look.dy !== 0 || look.scale !== 1) return null;
    visible++;
  }
  return visible;
}

interface Run {
  readonly start: number;
  end: number;
  readonly layers: number;
}

interface SceneFrames {
  readonly candidate: Omit<CoverCandidate, 'frame'>;
  readonly first: number;
  last: number;
  readonly runs: Run[];
}

/** The better of two runs: more layers on screen, then longer. */
function betterRun(a: Run | null, b: Run): Run {
  if (!a) return b;
  if (b.layers !== a.layers) return b.layers > a.layers ? b : a;
  return b.end - b.start > a.end - a.start ? b : a;
}

function addFrame(scene: SceneFrames, frame: number, layers: number | null): void {
  scene.last = frame;
  if (layers === null) return;
  const open = scene.runs[scene.runs.length - 1];
  if (open && open.end === frame - 1 && open.layers === layers) open.end = frame;
  else scene.runs.push({ start: frame, end: frame, layers });
}

function sceneCandidate(scene: SceneFrames): CoverCandidate {
  const best = scene.runs.reduce<Run | null>(betterRun, null);
  const [from, to] = best ? [best.start, best.end] : [scene.first, scene.last];
  return { ...scene.candidate, frame: Math.floor((from + to) / 2) };
}

/** One cover candidate per scene, in timeline order (see the module doc for the rule). */
export function coverCandidateFrames(timeline: VideoTimeline): readonly CoverCandidate[] {
  const scenes = new Map<string, SceneFrames>();
  const frames = timelineFrameCount(timeline);
  for (let i = 0; i < frames; i++) {
    const timeSec = frameTimeSec(timeline, i);
    const position = locateTimelineTime(timeline, timeSec);
    if (!position) continue;
    const key = `${position.chapterIndex}:${position.sceneIndex}`;
    let scene = scenes.get(key);
    if (!scene) {
      const { chapterIndex, sceneIndex } = position;
      scene = { candidate: { chapterIndex, sceneIndex, sceneId: position.scene.id }, first: i, last: i, runs: [] };
      scenes.set(key, scene);
    }
    // ADR-957 §3.21 — a frame inside a scene transition shows two scenes half-way: never a cover.
    addFrame(scene, i, isInSceneTransition(timeline, timeSec) ? null : settledLayerCount(position));
  }
  return [...scenes.values()].map(sceneCandidate);
}

/** Bright before dark, then sharper first, then earlier first; at most `count`. */
export function rankCoverCandidates(
  scored: readonly ScoredCoverCandidate[],
  count: number = COVER_SUGGESTION_COUNT,
): readonly ScoredCoverCandidate[] {
  return [...scored]
    .sort((a, b) => Number(a.dark) - Number(b.dark) || b.sharpness - a.sharpness || a.frame - b.frame)
    .slice(0, Math.max(0, count));
}
