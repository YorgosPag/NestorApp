/**
 * ADR-957 §3.16 · §3.18 — the human name of a timeline layer, as the panels that point at one say it
 * («“Sea view” under the TikTok UI»): its own text (first line) for a text layer, its kind otherwise.
 * Shared by the safe-zone list and the preflight list — one wording for the same layer.
 *
 * @module components/video-composer/timeline-layer-name
 */

import type { TimelineLayer, VideoTimeline } from '@/lib/media/video-composer';

export interface TimelineLayerAddress {
  readonly chapterIndex: number;
  readonly sceneIndex: number;
  readonly layerId: string;
}

export function timelineLayerName(
  timeline: VideoTimeline,
  address: TimelineLayerAddress,
  kindName: (kind: TimelineLayer['kind']) => string,
): string {
  const scene = timeline.chapters[address.chapterIndex]?.scenes[address.sceneIndex];
  const layer = scene?.layers.find((l) => l.id === address.layerId);
  if (!layer) return address.layerId;
  if (layer.kind === 'text') return layer.text.split('\n')[0];
  return kindName(layer.kind);
}
