/**
 * ADR-957 §3.18 · ADR-956 Δ37 — the caption CUES of a timeline: what the sidecar files (SRT/VTT) say, and when.
 *
 * A cue is a caption layer (`TimelineTextLayer.role === 'caption'`) with EXACTLY its on-screen window
 * (`layerWindow`, the SAME span the painter uses), shifted to video time. So the file and the burned text can never
 * disagree on words or timing — the same text and the same clock, as the big editors promise but derive twice.
 *
 * Pure.
 *
 * @module lib/media/video-composer/captions/caption-cues
 */

import { layerWindow } from '../layer-animation';
import type { TimelineLayer, TimelineTextLayer, VideoTimeline } from '../timeline-types';

export interface CaptionCue {
  /** Seconds from the start of the video. */
  readonly startSec: number;
  readonly endSec: number;
  /** The layer's text as painted (`\n` = the author's hard line break). */
  readonly text: string;
  /** Where the cue comes from — the preflight points the user at it. */
  readonly sceneId: string;
  readonly layerId: string;
}

/** A caption = a text layer marked `role: 'caption'` that says something (an empty one paints nothing). */
export function isCaptionLayer(layer: TimelineLayer): layer is TimelineTextLayer {
  return layer.kind === 'text' && layer.role === 'caption' && layer.text.trim().length > 0;
}

/**
 * The timeline WITHOUT its captions — what the editor's preview shows when the user hides them. Durations, scenes
 * and every other layer stay ⇒ the same frame count and clock, so the player keeps its frame. The MP4 and the cover
 * are rendered from the full timeline. Returns the SAME object when there is nothing to hide (stable identity).
 */
export function withoutCaptions(timeline: VideoTimeline): VideoTimeline {
  const hasCaptions = timeline.chapters.some((c) => c.scenes.some((s) => s.layers.some(isCaptionLayer)));
  if (!hasCaptions) return timeline;
  return {
    ...timeline,
    chapters: timeline.chapters.map((chapter) => ({
      ...chapter,
      scenes: chapter.scenes.map((scene) => ({ ...scene, layers: scene.layers.filter((l) => !isCaptionLayer(l)) })),
    })),
  };
}

/** Every caption cue of the video, ordered by start time (ties keep paint order). Empty ⇒ no captions. */
export function timelineCaptionCues(timeline: VideoTimeline): readonly CaptionCue[] {
  const cues: CaptionCue[] = [];
  let sceneStart = 0;
  for (const chapter of timeline.chapters) {
    for (const scene of chapter.scenes) {
      for (const layer of scene.layers) {
        if (!isCaptionLayer(layer)) continue;
        const { start, end } = layerWindow(layer, scene.durationSec);
        if (end <= start) continue;
        cues.push({
          startSec: sceneStart + start,
          endSec: sceneStart + end,
          text: layer.text.trim(),
          sceneId: scene.id,
          layerId: layer.id,
        });
      }
      sceneStart += scene.durationSec;
    }
  }
  return cues.sort((a, b) => a.startSec - b.startSec);
}
