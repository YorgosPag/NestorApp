/**
 * ADR-957 Φ2 — painters of the timeline layers (text · image · rect) on a 2D canvas.
 *
 * Every painter receives the layer box already in PIXELS and paints synchronously. The text painter wraps with
 * the ONE wrapping loop of the repo (`@/lib/text/text-wrap-lines`, ADR-957 Μ5) measured by the SAME context
 * that paints — preview and export therefore break lines identically (Δ20α).
 *
 * @module lib/media/video-composer/paint-layers
 */

import { VIDEO_ADAPTIVE_FIT } from '@/config/media-constants';
import { coverObjectPosition, type ObjectPosition, type PhotoFocalPoint } from '@/lib/listings/photo-focal-point';
import { wrapTextToLines } from '@/lib/text/text-wrap-lines';
import { backdropScratchCanvas } from './frame-canvas';
import type {
  TimelineCanvasContext,
  TimelineImage,
  TimelineImageFit,
  TimelineImageLayer,
  TimelineRectLayer,
  TimelineTextLayer,
} from './timeline-types';

/** A box in canvas pixels. */
export interface PixelBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const DEFAULT_LINE_HEIGHT = 1.25;

/**
 * **The ONE canvas font string of the timeline** — the painter sets it, and every caller that must know in advance
 * whether text fits (e.g. caption packing, `createCanvasTextMeasure`) measures with it. A second hand-written copy
 * would measure one font and paint another: lines the measurer thought fit would be silently dropped.
 */
export function timelineCanvasFont(fontWeight: TimelineTextLayer['fontWeight'], fontPx: number, fontFamily: string): string {
  return `${fontWeight} ${fontPx}px ${fontFamily}`;
}

/** Path of a rectangle with rounded corners; `radius` in pixels, clamped to half the shorter side. */
export function roundedRectPath(ctx: TimelineCanvasContext, box: PixelBox, radius: number): void {
  const r = Math.max(0, Math.min(radius, box.w / 2, box.h / 2));
  const { x, y, w, h } = box;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function cornerRadiusPx(box: PixelBox, fraction: number | undefined): number {
  return (fraction ?? 0) * Math.min(box.w, box.h);
}

export function paintRectLayer(ctx: TimelineCanvasContext, layer: TimelineRectLayer, box: PixelBox): void {
  ctx.fillStyle = layer.fill;
  roundedRectPath(ctx, box, cornerRadiusPx(box, layer.cornerRadius));
  ctx.fill();
}

/** `object-position` of a crop without a focal point — the centre, exactly as before focal points existed. */
const CENTRED: ObjectPosition = { x: 50, y: 50 };

/**
 * ADR-957 §3.25 — the share of the picture `cover` keeps along the axis it cuts (1 = nothing cut). The ONE answer
 * to «is the crop acceptable?» of `fit: 'adaptive'`.
 */
export function coverKeptFraction(image: Pick<TimelineImage, 'width' | 'height'>, box: Pick<PixelBox, 'w' | 'h'>): number {
  const imageAspect = image.width / image.height;
  const boxAspect = box.w / box.h;
  return Math.min(imageAspect, boxAspect) / Math.max(imageAspect, boxAspect);
}

/** Fill and crop, the kept part chosen by the ONE focal-point geometry of the repo (ADR-880 `coverObjectPosition`). */
function drawCover(ctx: TimelineCanvasContext, image: TimelineImage, box: PixelBox, focal?: PhotoFocalPoint): void {
  const scale = Math.max(box.w / image.width, box.h / image.height);
  const w = image.width * scale;
  const h = image.height * scale;
  const position = focal ? coverObjectPosition(image, box, focal) : CENTRED;
  ctx.drawImage(image.source, box.x + (box.w - w) * (position.x / 100), box.y + (box.h - h) * (position.y / 100), w, h);
}

function drawContain(ctx: TimelineCanvasContext, image: TimelineImage, box: PixelBox): void {
  const scale = Math.min(box.w / image.width, box.h / image.height);
  const w = image.width * scale;
  const h = image.height * scale;
  ctx.drawImage(image.source, box.x + (box.w - w) / 2, box.y + (box.h - h) / 2, w, h);
}

/**
 * The blurred, shaded fill of `adaptive`: the picture shrunk onto a small canvas, then enlarged with smoothing.
 * ⚠️ Every size comes from `box` — NEVER from `ctx.canvas`: inside a transition `ctx` is the scene scratch.
 */
function drawBlurredBackdrop(ctx: TimelineCanvasContext, image: TimelineImage, box: PixelBox, focal?: PhotoFocalPoint): void {
  const { blurLongSidePx, shade } = VIDEO_ADAPTIVE_FIT;
  const k = blurLongSidePx / Math.max(box.w, box.h);
  const small = backdropScratchCanvas(Math.max(1, Math.round(box.w * k)), Math.max(1, Math.round(box.h * k)));
  small.ctx.imageSmoothingEnabled = true;
  small.ctx.imageSmoothingQuality = 'high';
  drawCover(small.ctx, image, { x: 0, y: 0, w: small.canvas.width, h: small.canvas.height }, focal);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(small.canvas, box.x, box.y, box.w, box.h);
  ctx.fillStyle = shade;
  ctx.fillRect(box.x, box.y, box.w, box.h);
  ctx.restore();
}

/**
 * Draws `image` into `box` — `cover` (fill and crop, around `focal`) · `contain` (whole, letterboxed) · `adaptive`
 * (ADR-957 §3.25: cover if it keeps ≥ `VIDEO_ADAPTIVE_FIT.minCoverKeptFraction`, else whole over its blurred fill).
 */
export function drawFittedImage(
  ctx: TimelineCanvasContext,
  image: TimelineImage,
  box: PixelBox,
  fit: TimelineImageFit,
  focal?: PhotoFocalPoint,
): void {
  if (!(image.width > 0 && image.height > 0)) return;
  if (fit === 'contain') return drawContain(ctx, image, box);
  if (fit === 'cover' || coverKeptFraction(image, box) >= VIDEO_ADAPTIVE_FIT.minCoverKeptFraction) {
    return drawCover(ctx, image, box, focal);
  }
  drawBlurredBackdrop(ctx, image, box, focal);
  drawContain(ctx, image, box);
}

export function paintImageLayer(
  ctx: TimelineCanvasContext,
  layer: TimelineImageLayer,
  box: PixelBox,
  image: TimelineImage,
): void {
  ctx.save();
  roundedRectPath(ctx, box, cornerRadiusPx(box, layer.cornerRadius));
  ctx.clip();
  drawFittedImage(ctx, image, box, layer.fit, layer.focalPoint);
  ctx.restore();
}

/** Width in pixels of a run of text, in the font the caller has chosen. */
export type TextRunWidth = (text: string) => number;

/**
 * Visual lines of a text layer: hard breaks first, then the shared wrap per paragraph. The ONE layout of a text
 * block — the painter (`ctx.measureText`) and the auto height of an edited layer (`layer-edits`, a canvas measurer
 * in the SAME font string) both ask it, so the height a person sees is the height the painter fills.
 */
export function layoutTextLines(
  runWidth: TextRunWidth,
  text: string,
  maxWidth: number,
  maxLines: number,
): readonly string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    if (lines.length >= maxLines) break;
    if (!paragraph) {
      lines.push('');
      continue;
    }
    const wrapped = wrapTextToLines({
      text: paragraph,
      availableWidth: maxWidth,
      rangeWidth: (start, end) => runWidth(paragraph.slice(start, end)),
      maxLines: maxLines - lines.length,
    });
    for (const line of wrapped) lines.push(line.text);
  }
  return lines;
}

/** Font size and line pitch of a text layer, in pixels of a frame `frameHeight` tall — the ONE place of the default. */
export function textLayerMetrics(
  layer: Pick<TimelineTextLayer, 'fontSize' | 'lineHeight'>,
  frameHeight: number,
): { readonly fontPx: number; readonly linePx: number } {
  const fontPx = layer.fontSize * frameHeight;
  return { fontPx, linePx: fontPx * (layer.lineHeight ?? DEFAULT_LINE_HEIGHT) };
}

/**
 * Float noise tolerated when deciding how many lines fit a box: a box sized to EXACTLY `n` lines (auto height,
 * ADR-957 §3.26) must hold `n`, not `n − 1` because `n·pitch / pitch` came out as 2.9999999.
 */
const LINE_FIT_EPSILON = 1e-6;

/** How many lines of pitch `linePx` a box `boxHeightPx` tall holds (at least one) — the ONE answer. */
export function fittingLineCount(boxHeightPx: number, linePx: number): number {
  return Math.max(1, Math.floor(boxHeightPx / linePx + LINE_FIT_EPSILON));
}

function alignedX(layer: TimelineTextLayer, box: PixelBox): number {
  if (layer.align === 'center') return box.x + box.w / 2;
  return layer.align === 'end' ? box.x + box.w : box.x;
}

function firstLineTop(layer: TimelineTextLayer, box: PixelBox, blockHeight: number): number {
  if (layer.verticalAlign === 'middle') return box.y + (box.h - blockHeight) / 2;
  return layer.verticalAlign === 'bottom' ? box.y + box.h - blockHeight : box.y;
}

/** Paints a text layer; lines that do not fit the box height are not painted (preflight reports them, Δ36). */
export function paintTextLayer(
  ctx: TimelineCanvasContext,
  layer: TimelineTextLayer,
  box: PixelBox,
  frameHeight: number,
  fontFamily: string,
): void {
  const { fontPx, linePx } = textLayerMetrics(layer, frameHeight);
  if (!(fontPx > 0) || !(linePx > 0)) return;
  ctx.font = timelineCanvasFont(layer.fontWeight, fontPx, fontFamily);
  ctx.fillStyle = layer.color;
  ctx.textAlign = layer.align === 'center' ? 'center' : layer.align === 'end' ? 'right' : 'left';
  ctx.textBaseline = 'middle';
  const lines = layoutTextLines((run) => ctx.measureText(run).width, layer.text, box.w, fittingLineCount(box.h, linePx));
  const top = firstLineTop(layer, box, lines.length * linePx);
  const x = alignedX(layer, box);
  lines.forEach((line, i) => ctx.fillText(line, x, top + linePx * (i + 0.5)));
}
