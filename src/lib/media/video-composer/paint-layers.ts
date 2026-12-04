/**
 * ADR-957 Φ2 — painters of the timeline layers (text · image · rect) on a 2D canvas.
 *
 * Every painter receives the layer box already in PIXELS and paints synchronously. The text painter wraps with
 * the ONE wrapping loop of the repo (`@/lib/text/text-wrap-lines`, ADR-957 Μ5) measured by the SAME context
 * that paints — preview and export therefore break lines identically (Δ20α).
 *
 * @module lib/media/video-composer/paint-layers
 */

import { wrapTextToLines } from '@/lib/text/text-wrap-lines';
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

/** Draws `image` into `box` (cover = fill and crop · contain = fit whole, letterboxed). */
export function drawFittedImage(
  ctx: TimelineCanvasContext,
  image: TimelineImage,
  box: PixelBox,
  fit: TimelineImageFit,
): void {
  if (!(image.width > 0 && image.height > 0)) return;
  const scale = fit === 'cover'
    ? Math.max(box.w / image.width, box.h / image.height)
    : Math.min(box.w / image.width, box.h / image.height);
  const w = image.width * scale;
  const h = image.height * scale;
  ctx.drawImage(image.source, box.x + (box.w - w) / 2, box.y + (box.h - h) / 2, w, h);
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
  drawFittedImage(ctx, image, box, layer.fit);
  ctx.restore();
}

/** Visual lines of a text layer: hard breaks first, then the shared wrap per paragraph. */
export function layoutTextLines(
  ctx: TimelineCanvasContext,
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
      rangeWidth: (start, end) => ctx.measureText(paragraph.slice(start, end)).width,
      maxLines: maxLines - lines.length,
    });
    for (const line of wrapped) lines.push(line.text);
  }
  return lines;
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
  const fontPx = layer.fontSize * frameHeight;
  const linePx = fontPx * (layer.lineHeight ?? DEFAULT_LINE_HEIGHT);
  if (!(fontPx > 0) || !(linePx > 0)) return;
  ctx.font = timelineCanvasFont(layer.fontWeight, fontPx, fontFamily);
  ctx.fillStyle = layer.color;
  ctx.textAlign = layer.align === 'center' ? 'center' : layer.align === 'end' ? 'right' : 'left';
  ctx.textBaseline = 'middle';
  const maxLines = Math.max(1, Math.floor(box.h / linePx));
  const lines = layoutTextLines(ctx, layer.text, box.w, maxLines);
  const top = firstLineTop(layer, box, lines.length * linePx);
  const x = alignedX(layer, box);
  lines.forEach((line, i) => ctx.fillText(line, x, top + linePx * (i + 0.5)));
}
