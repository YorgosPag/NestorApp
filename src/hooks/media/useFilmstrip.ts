'use client';
/**
 * @fileoverview **Η λωρίδα μικρογραφιών της προεπισκόπησης** (ADR-957 §3.17) — συνεχές filmstrip ευθυγραμμισμένο με τον
 * χρόνο (Premiere · Final Cut · YouTube Studio), ζωγραφισμένο σε **ΕΝΑΝ καμβά sprite** (τα storyboard sprites του
 * YouTube) με τον ΕΝΑ `renderTimelineFrame`.
 * @related lib/media/video-composer/filmstrip-frames (ποιο καρέ ανά πλακίδιο) · components/video-composer/TimelineFilmstrip
 * @module hooks/media/useFilmstrip
 *
 * 🔑 **Καμβάς, όχι εικόνες**: κανένα WebP, κανένα object URL να ανακληθεί — ένα `drawImage` ανά πλακίδιο.
 * 🔑 **Παραχώρηση στον browser ανά πλακίδιο** (`sleep(0)`, SSoT `lib/async-utils`) και **εγκατάλειψη** όταν αλλάξει
 *   χρονολόγιο, assets ή μέγεθος — καμία μπαγιάτικη λωρίδα, κανένα κόλλημα του player.
 * 🔑 **Αλλαγή σκηνής = κενό**: `clearRect` 2 css px στο σημείο της κοπής — φαίνεται το φόντο του θέματος, χωρίς
 *   σκληρογραμμένο χρώμα στον καμβά.
 * 🔑 **Hover με ακρίβεια καρέ** (`paintFilmstripPreview`): το ΑΚΡΙΒΕΣ καρέ κάτω από τον δείκτη, από τον ίδιο ζωγράφο
 *   — το YouTube δείχνει το πλησιέστερο sprite.
 */
import { useEffect, type RefObject } from 'react';

import { sleep } from '@/lib/async-utils';
import {
  createFrameCanvas,
  filmstripFrames,
  frameTimeSec,
  renderTimelineFrame,
  sceneCutFrames,
  timelineFrameCount,
  timelineGeometry,
  type TimelineAssets,
  type VideoTimeline,
} from '@/lib/media/video-composer';
import { createModuleLogger } from '@/lib/telemetry';

const logger = createModuleLogger('FILMSTRIP');

/** Πλάτος του κενού μιας αλλαγής σκηνής (css px). */
const CUT_GAP_CSS_PX = 2;

export interface FilmstripPaint {
  readonly timeline: VideoTimeline;
  readonly assets: TimelineAssets;
  /** Μέγεθος της λωρίδας σε css px (`0` = δεν μετρήθηκε ακόμη ⇒ δεν ζωγραφίζεται τίποτα). */
  readonly width: number;
  readonly height: number;
}

interface Slot {
  readonly x: number;
  readonly width: number;
}

/** Το πλακίδιο (`tileW × tileH`) στη θέση `slot`, γεμίζοντάς τη χωρίς παραμόρφωση (κόβεται το περίσσευμα, κεντραρισμένα). */
function drawTileCover(
  ctx: CanvasRenderingContext2D,
  tile: CanvasImageSource,
  tileW: number,
  tileH: number,
  slot: Slot,
): void {
  if (slot.width <= tileW) {
    ctx.drawImage(tile, (tileW - slot.width) / 2, 0, slot.width, tileH, slot.x, 0, slot.width, tileH);
    return;
  }
  const sourceH = tileH * (tileW / slot.width);
  ctx.drawImage(tile, 0, (tileH - sourceH) / 2, tileW, sourceH, slot.x, 0, slot.width, tileH);
}

function clearCutGaps(ctx: CanvasRenderingContext2D, timeline: VideoTimeline, widthPx: number, heightPx: number, dpr: number) {
  const frameCount = timelineFrameCount(timeline);
  const gap = Math.max(1, Math.round(CUT_GAP_CSS_PX * dpr));
  for (const cut of sceneCutFrames(timeline)) {
    ctx.clearRect(Math.round((cut / frameCount) * widthPx - gap / 2), 0, gap, heightPx);
  }
}

async function paintFilmstrip(canvas: HTMLCanvasElement, paint: FilmstripPaint, isStale: () => boolean): Promise<void> {
  const dpr = window.devicePixelRatio || 1;
  const widthPx = Math.round(paint.width * dpr);
  const heightPx = Math.round(paint.height * dpr);
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const geometry = timelineGeometry(paint.timeline);
  const tileW = Math.max(1, Math.round((heightPx * geometry.width) / geometry.height));
  const frames = filmstripFrames(paint.timeline, Math.max(1, Math.round(widthPx / tileW)));
  const tile = createFrameCanvas(tileW, heightPx);
  for (let i = 0; i < frames.length; i++) {
    await sleep(0);
    if (isStale()) return;
    const time = frameTimeSec(paint.timeline, frames[i]);
    renderTimelineFrame(tile.ctx, paint.timeline, time, { width: tileW, height: heightPx }, paint.assets);
    const x = Math.round((i * widthPx) / frames.length);
    const nextX = Math.round(((i + 1) * widthPx) / frames.length);
    drawTileCover(ctx, tile.canvas, tileW, heightPx, { x, width: nextX - x });
  }
  clearCutGaps(ctx, paint.timeline, widthPx, heightPx, dpr);
}

/** Ζωγραφίζει τη λωρίδα στον `canvasRef` — ξανά, και μόνο, όταν αλλάξει χρονολόγιο, assets ή μέγεθος. */
export function useFilmstrip(canvasRef: RefObject<HTMLCanvasElement | null>, paint: FilmstripPaint): void {
  const { timeline, assets, width, height } = paint;
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !(width > 0) || !(height > 0)) return;
    let stale = false;
    paintFilmstrip(canvas, { timeline, assets, width, height }, () => stale).catch((error: unknown) => {
      if (!stale) logger.warn('filmstrip paint failed', { error });
    });
    return () => {
      stale = true;
    };
  }, [canvasRef, timeline, assets, width, height]);
}

/**
 * Το ΑΚΡΙΒΕΣ καρέ `frame` στον καμβά προεπισκόπησης του hover, στο εγγενές μέγεθός του (`width/height` του καμβά).
 * Σύγχρονο: ένα καρέ μικρού μεγέθους κοστίζει λίγα ms.
 */
export function paintFilmstripPreview(
  canvas: HTMLCanvasElement,
  timeline: VideoTimeline,
  assets: TimelineAssets,
  frame: number,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const size = { width: canvas.width, height: canvas.height };
  renderTimelineFrame(ctx, timeline, frameTimeSec(timeline, frame), size, assets);
}
