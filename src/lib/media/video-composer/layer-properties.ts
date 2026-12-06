/**
 * ADR-957 §3.28 (Φ2β) — what the layer PROPERTIES panel reads and writes, as pure functions (tested without a DOM).
 *
 * 🔑 The panel finds a layer by KEY (`sceneId/layerId`), never by time: it shows the layer while the playhead is
 *   outside its window, and while the video plays. It writes the layer's OWN box (base), never the moving one.
 * 🔑 Output pixels ↔ frame fractions is ONE conversion, shared by the panel's fields and the frame editor's live
 *   region: a number the person reads is exactly a number they can type back.
 * 🔑 A typeface offers only the weights its files really have (`VIDEO_FONTS` faces): Liberation Sans ships 400/700,
 *   so 600 would be FAKED by the browser — the menu never offers it, and a font change moves the weight to the
 *   nearest real one in the SAME step.
 *
 * @module lib/media/video-composer/layer-properties
 */

import { isVideoFontId, VIDEO_FONTS, type VideoFontId } from '@/config/video-fonts';
import { layerEditKey, TEXT_LAYER_FONT_WEIGHTS, type LayerEdit } from './layer-edits';
import type { VideoFrameGeometry } from './timeline-timing';
import type { TimelineBox, TimelineLayer, TimelineTextLayer, VideoTimeline } from './timeline-types';

type FontWeight = TimelineTextLayer['fontWeight'];
type FrameSize = Pick<VideoFrameGeometry, 'width' | 'height'>;

/** A box in whole output-video pixels. */
export interface BoxInPixels {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** The layer of `key` in the timeline, or `null` (a stale key: the layer is gone). */
export function layerByKey(timeline: VideoTimeline, key: string): TimelineLayer | null {
  for (const chapter of timeline.chapters) {
    for (const scene of chapter.scenes) {
      const layer = scene.layers.find((candidate) => layerEditKey(scene.id, candidate.id) === key);
      if (layer) return layer;
    }
  }
  return null;
}

export function boxToOutputPixels(box: TimelineBox, frame: FrameSize): BoxInPixels {
  const px = (value: number, size: number) => Math.round(value * size);
  return { x: px(box.x, frame.width), y: px(box.y, frame.height), w: px(box.w, frame.width), h: px(box.h, frame.height) };
}

export function boxFromOutputPixels(box: BoxInPixels, frame: FrameSize): TimelineBox {
  return { x: box.x / frame.width, y: box.y / frame.height, w: box.w / frame.width, h: box.h / frame.height };
}

/** `TimelineTextLayer.fontSize` is a fraction of the frame HEIGHT. */
export function fontSizeToOutputPixels(fontSize: number, frame: FrameSize): number {
  return Math.round(fontSize * frame.height);
}

export function fontSizeFromOutputPixels(px: number, frame: FrameSize): number {
  return px / frame.height;
}

function coversWeight(fontId: VideoFontId, weight: number): boolean {
  return VIDEO_FONTS[fontId].faces.some((face) =>
    typeof face.weight === 'number' ? face.weight === weight : weight >= face.weight[0] && weight <= face.weight[1],
  );
}

/** The weights a layer may take in a typeface. No registered typeface (the timeline's family) ⇒ every weight. */
export function videoFontWeights(fontId: VideoFontId | undefined): readonly FontWeight[] {
  if (!isVideoFontId(fontId)) return TEXT_LAYER_FONT_WEIGHTS;
  return TEXT_LAYER_FONT_WEIGHTS.filter((weight) => coversWeight(fontId, weight));
}

/** The real weight of `fontId` closest to `weight` (ties ⇒ the lighter one). */
export function nearestFontWeight(fontId: VideoFontId, weight: FontWeight): FontWeight {
  const weights = videoFontWeights(fontId);
  return weights.reduce((best, candidate) =>
    Math.abs(candidate - weight) < Math.abs(best - weight) ? candidate : best, weights[0] ?? weight);
}

const HEX6 = /^#[0-9a-f]{6}$/i;
const HEX3 = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i;

/**
 * A layer colour as the `#rrggbb` a colour input accepts, or `null` when it is another CSS form (a stored `rgba(…)`
 * or a name): the field then shows no swatch value of its own, and nothing is written until the person picks one.
 */
export function toHexColour(colour: string): string | null {
  if (HEX6.test(colour)) return colour.toLowerCase();
  const short = HEX3.exec(colour);
  return short ? `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`.toLowerCase() : null;
}

/** The patch of a font change: the typeface, and the weight too when the new one does not have the current weight. */
export function fontChangePatch(layer: Pick<TimelineTextLayer, 'fontWeight'>, fontId: VideoFontId): LayerEdit {
  const fontWeight = nearestFontWeight(fontId, layer.fontWeight);
  return fontWeight === layer.fontWeight ? { fontId } : { fontId, fontWeight };
}
