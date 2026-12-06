/**
 * ADR-957 Φ2 · Δ20α · Μ4 — paints ONE frame of a timeline. The same function serves the live preview and the
 * MP4 export: what you see is what you download.
 *
 * Deterministic: the frame is a function of (timeline, time, assets) only. Assets are decoded beforehand
 * (`collectTimelineAssetIds`), so painting never waits on the network and never differs between runs.
 *
 * @module lib/media/video-composer/render-timeline-frame
 */

import { transformContext } from '@/lib/geometry/affine-2x3';
import { degToRad } from '@/lib/geometry/angle';
import { layerAppearanceAt, type LayerAppearance } from './layer-animation';
import { drawFittedImage, paintImageLayer, paintRectLayer, paintTextLayer, type PixelBox } from './paint-layers';
import { sceneScratchCanvas } from './frame-canvas';
import { paintMascotLayer } from './mascot/paint-mascot-layer';
import { paintDraftingPaper } from './paint-drafting-paper';
import { turnAboutAffine } from './rotated-box';
import { frameCompositionAt, isSceneGeometryAtRest, type SceneLook, type SceneOnScreen } from './scene-transition';
import type {
  TimelineAssets,
  TimelineBackground,
  TimelineCanvasContext,
  TimelineImage,
  TimelineLayer,
  TimelineScene,
  VideoTimeline,
} from './timeline-types';
import { TimelineCompositionError } from './timeline-errors';
import { resolveLayerFontFamily } from './video-font-loading';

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
  if (background.kind === 'drafting-paper') {
    paintDraftingPaper(ctx, frame, background.tint);
    return;
  }
  drawFittedImage(ctx, requireAsset(assets, background.assetId), frame, background.fit, background.focalPoint);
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
  /** Asked per text layer (`resolveLayerFontFamily`, ADR-957 §3.26) — never read as one family for all. */
  readonly timeline: Pick<VideoTimeline, 'fontFamily'>;
}

function paintLayer(fc: FrameContext, layer: TimelineLayer, look: LayerAppearance, sceneSec: number): void {
  const box = animatedBox(layer, look, fc.frame);
  fc.ctx.save();
  fc.ctx.globalAlpha = look.opacity;
  // ADR-957 §3.30 — ONE turn about the animated box centre, in pixels (square); the painters stay unturned.
  if (layer.rotation) {
    transformContext(fc.ctx, turnAboutAffine(degToRad(layer.rotation), { x: box.x + box.w / 2, y: box.y + box.h / 2 }));
  }
  if (layer.kind === 'text') paintTextLayer(fc.ctx, layer, box, fc.frame.h, resolveLayerFontFamily(layer, fc.timeline));
  else if (layer.kind === 'image') paintImageLayer(fc.ctx, layer, box, requireAsset(fc.assets, layer.assetId));
  else if (layer.kind === 'mascot') paintMascotLayer(fc.ctx, layer, box, sceneSec);
  else paintRectLayer(fc.ctx, layer, box);
  fc.ctx.restore();
}

/** Background + layers of one scene at its (held) scene time, in the frame's coordinates. */
function paintScene(fc: FrameContext, scene: TimelineScene, localSec: number): void {
  paintBackground(fc.ctx, scene.background, fc.frame, fc.assets);
  for (const layer of scene.layers) {
    const look = layerAppearanceAt(layer, localSec, scene.durationSec);
    if (look && look.opacity > 0) paintLayer(fc, layer, look, localSec);
  }
}

/** Clip, offset and scale (about the frame centre) of a scene look — the canvas form of `sceneBoxOnFrame`. */
function applySceneGeometry(ctx: TimelineCanvasContext, look: SceneLook, frame: PixelBox): void {
  if (isSceneGeometryAtRest(look)) return;
  if (look.clip) {
    ctx.beginPath();
    ctx.rect(look.clip.x * frame.w, look.clip.y * frame.h, look.clip.w * frame.w, look.clip.h * frame.h);
    ctx.clip();
  }
  ctx.translate(frame.w / 2 + look.dx * frame.w, frame.h / 2 + look.dy * frame.h);
  ctx.scale(look.scale, look.scale);
  ctx.translate(-frame.w / 2, -frame.h / 2);
}

/**
 * ADR-957 §3.21 — one scene of the composition. A partly transparent scene is painted OPAQUE on the ONE scratch
 * canvas first and then blended as a whole: painted straight, its text would let the other scene show through.
 */
function paintSceneOnScreen(fc: FrameContext, on: SceneOnScreen): void {
  const { look, position } = on;
  if (look.opacity <= 0) return;
  const { ctx, frame } = fc;
  ctx.save();
  if (look.opacity >= 1) {
    applySceneGeometry(ctx, look, frame);
    paintScene(fc, position.scene, position.localSec);
  } else {
    const scratch = sceneScratchCanvas(frame.w, frame.h);
    applySceneGeometry(scratch.ctx, look, frame);
    paintScene({ ...fc, ctx: scratch.ctx }, position.scene, position.localSec);
    ctx.globalAlpha = look.opacity;
    ctx.drawImage(scratch.canvas, 0, 0);
  }
  ctx.restore();
}

/**
 * Paints the frame at `timeSec` onto `ctx`, whose canvas is `width × height` pixels (the profile size for
 * export, any size for preview — geometry is in fractions). Inside a scene transition both scenes are painted,
 * as `frameCompositionAt` says (ADR-957 §3.21).
 */
export function renderTimelineFrame(
  ctx: TimelineCanvasContext,
  timeline: VideoTimeline,
  timeSec: number,
  size: { readonly width: number; readonly height: number },
  assets: TimelineAssets,
): void {
  const composition = frameCompositionAt(timeline, timeSec);
  if (!composition) throw new TimelineCompositionError('empty-timeline');
  const frame: PixelBox = { x: 0, y: 0, w: size.width, h: size.height };
  const fc: FrameContext = { ctx, frame, assets, timeline };
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.clearRect(0, 0, frame.w, frame.h);
  for (const on of composition.scenes) paintSceneOnScreen(fc, on);
  if (composition.veil && composition.veil.opacity > 0) {
    ctx.globalAlpha = composition.veil.opacity;
    ctx.fillStyle = composition.veil.color;
    ctx.fillRect(0, 0, frame.w, frame.h);
  }
  ctx.restore();
}
