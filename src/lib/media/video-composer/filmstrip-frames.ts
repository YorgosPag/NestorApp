/**
 * ADR-957 §3.17 — «which frame does each filmstrip tile show?»
 *
 * Premiere, Final Cut and YouTube Studio draw a continuous filmstrip aligned with time: N equal slices, each showing
 * the frame at its time. They only have pixels, so a slice that lands mid-fade shows half a fade. The composer KNOWS
 * when a frame is at rest — the SAME rule as the cover candidates (`settledLayerCount`) — so each tile shows the
 * frame at rest nearest to its centre, inside its own slice AND its own scene (a tile never borrows a neighbour's
 * picture or the other side of a cut). A slice with no frame at rest shows its centre: the video IS moving there.
 *
 * Pure functions of the timeline: the same tile count always gives the same frames.
 *
 * @module lib/media/video-composer/filmstrip-frames
 */

import { settledLayerCount } from './cover-frame-candidates';
import { frameTimeSec, locateTimelineTime, timelineFrameCount } from './timeline-timing';
import type { VideoTimeline } from './timeline-types';

interface FrameFact {
  /** `chapter:scene` — which scene the frame belongs to (`''` for a timeline without scenes). */
  readonly scene: string;
  readonly settled: boolean;
}

function frameFacts(timeline: VideoTimeline): readonly FrameFact[] {
  const facts: FrameFact[] = [];
  const frameCount = timelineFrameCount(timeline);
  for (let i = 0; i < frameCount; i++) {
    const position = locateTimelineTime(timeline, frameTimeSec(timeline, i));
    facts.push(
      position
        ? { scene: `${position.chapterIndex}:${position.sceneIndex}`, settled: settledLayerCount(position) !== null }
        : { scene: '', settled: false },
    );
  }
  return facts;
}

/** The frame at rest closest to `center` within `[from, to]` and the scene of `center`; else `center`. */
function nearestSettledFrame(facts: readonly FrameFact[], center: number, from: number, to: number): number {
  const scene = facts[center].scene;
  const fits = (frame: number) => frame >= from && frame <= to && facts[frame].scene === scene && facts[frame].settled;
  for (let distance = 0; center - distance >= from || center + distance <= to; distance++) {
    if (fits(center - distance)) return center - distance;
    if (fits(center + distance)) return center + distance;
  }
  return center;
}

/** One frame per tile, in time order, for a filmstrip of `tileCount` equal slices (at least one). */
export function filmstripFrames(timeline: VideoTimeline, tileCount: number): readonly number[] {
  const facts = frameFacts(timeline);
  const frames = facts.length;
  const count = Math.max(1, Math.floor(tileCount));
  return Array.from({ length: count }, (_, i) => {
    const from = Math.min(frames - 1, Math.floor((i * frames) / count));
    const to = Math.max(from, Math.min(frames - 1, Math.ceil(((i + 1) * frames) / count) - 1));
    const center = Math.min(to, Math.max(from, Math.floor(((i + 0.5) * frames) / count)));
    return nearestSettledFrame(facts, center, from, to);
  });
}

/** The frame under a pointer at `ratio` (0 … 1) of a time-aligned strip of `frameCount` frames. */
export function frameAtRatio(ratio: number, frameCount: number): number {
  const safe = Number.isFinite(ratio) ? Math.min(Math.max(ratio, 0), 1) : 0;
  return Math.min(frameCount - 1, Math.max(0, Math.floor(safe * frameCount)));
}
