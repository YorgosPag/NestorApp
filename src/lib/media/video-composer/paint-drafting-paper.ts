/**
 * ADR-957 §3.32 · ADR-956 Ε5 (α2 «Χαρτί σχεδίου») — the drafting-paper background: near-white paper, a faint
 * engineer's grid (fine + bold every fifth line) and a tinted floor band, all in the background's `tint`.
 *
 * 🔑 The tint is laid with `globalAlpha` over the paper — the canvas form of the sketch's
 * `color-mix(in srgb, tint N%, white)` — so any CSS colour works, no parsing.
 * 🔑 The grid is sized from the SHORT side of the frame, so 9:16, 16:9 and 1:1 show squares of the same size.
 *
 * @module lib/media/video-composer/paint-drafting-paper
 */

import type { PixelBox } from './paint-layers';
import type { TimelineCanvasContext } from './timeline-types';

/** The look of the α2 sketch, in units of 1/360 of the frame's short side. */
export const DRAFTING_PAPER = {
  paper: '#fdfdfb',
  unitsOnShortSide: 360,
  fineStep: 12,
  boldEvery: 5,
  fineWidth: 0.6,
  boldWidth: 1.2,
  fineAlpha: 0.14,
  boldAlpha: 0.24,
  /** The floor band starts at this fraction of the height (500/640 in the sketch). */
  floorTop: 500 / 640,
  floorAlpha: 0.1,
} as const;

function gridLines(ctx: TimelineCanvasContext, frame: PixelBox, step: number, width: number, alpha: number): void {
  ctx.globalAlpha = alpha;
  ctx.lineWidth = width;
  ctx.beginPath();
  for (let x = frame.x; x <= frame.x + frame.w; x += step) {
    ctx.moveTo(x, frame.y);
    ctx.lineTo(x, frame.y + frame.h);
  }
  for (let y = frame.y; y <= frame.y + frame.h; y += step) {
    ctx.moveTo(frame.x, y);
    ctx.lineTo(frame.x + frame.w, y);
  }
  ctx.stroke();
}

export function paintDraftingPaper(ctx: TimelineCanvasContext, frame: PixelBox, tint: string): void {
  const unit = Math.min(frame.w, frame.h) / DRAFTING_PAPER.unitsOnShortSide;
  const fine = DRAFTING_PAPER.fineStep * unit;
  ctx.save();
  ctx.fillStyle = DRAFTING_PAPER.paper;
  ctx.fillRect(frame.x, frame.y, frame.w, frame.h);
  ctx.strokeStyle = tint;
  gridLines(ctx, frame, fine, DRAFTING_PAPER.fineWidth * unit, DRAFTING_PAPER.fineAlpha);
  gridLines(ctx, frame, fine * DRAFTING_PAPER.boldEvery, DRAFTING_PAPER.boldWidth * unit, DRAFTING_PAPER.boldAlpha);
  ctx.globalAlpha = DRAFTING_PAPER.floorAlpha;
  ctx.fillStyle = tint;
  const floorY = frame.y + frame.h * DRAFTING_PAPER.floorTop;
  ctx.fillRect(frame.x, floorY, frame.w, frame.y + frame.h - floorY);
  ctx.restore();
}
