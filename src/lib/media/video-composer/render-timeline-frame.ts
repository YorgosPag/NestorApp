/**
 * ADR-957 Φ2 · Δ20α · Μ4 — paints ONE frame of a timeline. The same function serves the live preview and the
 * MP4 export: what you see is what you download.
 *
 * Deterministic: the frame is a function of (timeline, time, assets) only. Assets are decoded beforehand
 * (`collectTimelineAssetIds`), so painting never waits on the network and never differs between runs.
 *
 * @module lib/media/video-composer/render-timeline-frame
 */

import { layerAppearanceAt, type LayerAppearance } from './layer-animation';
import { drawFittedImage, paintImageLayer, paintRectLayer, paintTextLayer, type PixelBox } from './paint-layers';
import { locateTimelineTime } from './timeline-timing';
import type {
  TimelineAssets,
  TimelineBackground,
  TimelineCanvasContext,
  TimelineImage,
  TimelineLayer,
  VideoTimeline,
} from './timeline-types';
import { TimelineCompositionError } from './timeline-errors';

/** Every asset id the timeline paints — the caller loads exactly these before rendering or exporting. */
export function collectTimelineAssetIds(timeline: VideoTimeline): readonly string[] {
  const ids = new Set<string>();
  for (const chapter of timeline.chapters) {
    for (const scene of chapter.scenes) {
      if (scene.background.kind === 'image') ids.add(scene.background.assetId);
      for (const layer of scene.layers) if (layer.kind === 'image') ids.add(layer.assetId);
    }
  }
  return [...ids];
}

function requireAsset(assets: TimelineAssets, assetId: string): TimelineImage {
  const image = assets.get(assetId);
  if (!image) throw new TimelineCompositionError('missing-asset', assetId);
  return image;
}

function paintBackground(
  ctx: TimelineCanvasContext,
  background: TimelineBackground,
  frame: PixelBox,
  assets: TimelineAssets,
): void {
  if (background.kind === 'color') {
    ctx.fillStyle = background.color;
    ctx.fillRect(frame.x, frame.y, frame.w, frame.h);
    return;
  }
  drawFittedImage(ctx, requireAsset(assets, background.assetId), frame, background.fit);
}

/**
 * The layer box in `frame` units, after the appearance offset and scale (scale is about the box centre).
 * The ONE answer to «where is this layer now?» — painting (pixels) and the safe-zone check (fractions, frame
 * = unit box) both ask it.
 */
export function animatedBox(layer: TimelineLayer, look: LayerAppearance, frame: PixelBox): PixelBox {
  const w = layer.box.w * frame.w * look.scale;
  const h = layer.box.h * frame.h * look.scale;
  const cx = (layer.box.x + layer.box.w / 2 + look.dx) * frame.w;
  const cy = (layer.box.y + layer.box.h / 2 + look.dy) * frame.h;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

interface FrameContext {
  readonly ctx: TimelineCanvasContext;
  readonly frame: PixelBox;
  readonly assets: TimelineAssets;
  readonly fontFamily: string;
}

function paintLayer(fc: FrameContext, layer: TimelineLayer, look: LayerAppearance): void {
  const box = animatedBox(layer, look, fc.frame);
  fc.ctx.save();
  fc.ctx.globalAlpha = look.opacity;
  if (layer.kind === 'text') paintTextLayer(fc.ctx, layer, box, fc.frame.h, fc.fontFamily);
  else if (layer.kind === 'image') paintImageLayer(fc.ctx, layer, box, requireAsset(fc.assets, layer.assetId));
  else paintRectLayer(fc.ctx, layer, box);
  fc.ctx.restore();
}

/**
 * Paints the frame at `timeSec` onto `ctx`, whose canvas is `width × height` pixels (the profile size for
 * export, any size for preview — geometry is in fractions).
 */
export function renderTimelineFrame(
  ctx: TimelineCanvasContext,
  timeline: VideoTimeline,
  timeSec: number,
  size: { readonly width: number; readonly height: number },
  assets: TimelineAssets,
): void {
  const position = locateTimelineTime(timeline, timeSec);
  if (!position) throw new TimelineCompositionError('empty-timeline');
  const frame: PixelBox = { x: 0, y: 0, w: size.width, h: size.height };
  const fc: FrameContext = { ctx, frame, assets, fontFamily: timeline.fontFamily };
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.clearRect(0, 0, frame.w, frame.h);
  paintBackground(ctx, position.scene.background, frame, assets);
  for (const layer of position.scene.layers) {
    const look = layerAppearanceAt(layer, position.localSec, position.scene.durationSec);
    if (look && look.opacity > 0) paintLayer(fc, layer, look);
  }
  ctx.restore();
}
