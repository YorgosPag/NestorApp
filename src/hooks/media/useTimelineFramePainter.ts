'use client';
/**
 * @fileoverview **Ο ζωγράφος του καρέ της προεπισκόπησης** — με τον ΕΝΑ `renderTimelineFrame` (Δ20α), σε όποια κλίμακα
 * ορίσει η ανάλυση αναπαραγωγής (ADR-957 §3.17).
 * @related hooks/media/usePlaybackResolution (η κλίμακα + η μέτρηση) · components/video-composer/TimelinePreviewPlayer
 * @module hooks/media/useTimelineFramePainter
 *
 * 🔑 **Ο ορατός καμβάς κρατά ΠΑΝΤΑ τις πλήρεις διαστάσεις του**: αλλαγή του `width/height` θα άλλαζε το εγγενές μέγεθος
 *   ⇒ το κουτί CSS (`w-auto`) θα πηδούσε όταν ξεκινά η αναπαραγωγή, και θα καθάριζε τον καμβά. Σε κλίμακα < 1 το καρέ
 *   ζωγραφίζεται σε καμβά εκτός οθόνης (`createFrameCanvas`, ένας ανά μέγεθος) και ένα `drawImage` το απλώνει στον ορατό.
 * 🔑 **Πριν δει ο browser το commit** (`useLayoutEffect`): το καρέ στην οθόνη είναι πάντα το καρέ της κατάστασης.
 * 🔑 Ο χρόνος κάθε ζωγραφικής αναφέρεται στον καλούντα (`onPainted`) — έτσι μετρά η Αυτόματη ανάλυση.
 */
import { useLayoutEffect, useRef, type RefObject } from 'react';

import {
  createFrameCanvas,
  renderTimelineFrame,
  timelineGeometry,
  type PlaybackScale,
  type TimelineAssets,
  type VideoTimeline,
} from '@/lib/media/video-composer';

type FrameCanvas = ReturnType<typeof createFrameCanvas>;

export interface FramePaintRequest {
  readonly timeline: VideoTimeline;
  readonly timeSec: number;
  readonly assets: TimelineAssets;
  readonly scale: PlaybackScale;
  /** Μόνο τα καρέ αναπαραγωγής μετρούν (`null` = μη μετράς — π.χ. σε παύση). */
  readonly onPainted: ((paintMs: number, scale: PlaybackScale) => void) | null;
  /**
   * Αλλάζει όταν κάτι ΕΚΤΟΣ αιτήματος άλλαξε το τι ζωγραφίζεται — π.χ. φορτώθηκε γραμματοσειρά (`useTimelineFonts`
   * → `version`, ADR-957 §3.27): ίδιο timeline/χρόνος, άλλα pixels ⇒ ξαναζωγράφισε. Απών = ποτέ.
   */
  readonly repaintKey?: number;
}

/** Ο καμβάς εκτός οθόνης για `width × height` — ξαναχρησιμοποιείται όσο δεν αλλάζει μέγεθος. */
function offscreenFor(cache: { current: FrameCanvas | null }, width: number, height: number): FrameCanvas {
  const cached = cache.current;
  if (cached && cached.canvas.width === width && cached.canvas.height === height) return cached;
  cache.current = createFrameCanvas(width, height);
  return cache.current;
}

function paintFrame(ctx: CanvasRenderingContext2D, request: FramePaintRequest, cache: { current: FrameCanvas | null }) {
  const { timeline, timeSec, assets, scale } = request;
  const full = timelineGeometry(timeline);
  if (scale === 1) {
    renderTimelineFrame(ctx, timeline, timeSec, full, assets);
    return;
  }
  const size = { width: Math.max(1, Math.round(full.width * scale)), height: Math.max(1, Math.round(full.height * scale)) };
  const offscreen = offscreenFor(cache, size.width, size.height);
  renderTimelineFrame(offscreen.ctx, timeline, timeSec, size, assets);
  ctx.clearRect(0, 0, full.width, full.height);
  ctx.drawImage(offscreen.canvas, 0, 0, full.width, full.height);
}

export function useTimelineFramePainter(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  request: FramePaintRequest,
): void {
  const cache = useRef<FrameCanvas | null>(null);
  const { timeline, timeSec, assets, scale, onPainted, repaintKey } = request;
  useLayoutEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const started = performance.now();
    paintFrame(ctx, { timeline, timeSec, assets, scale, onPainted }, cache);
    onPainted?.(performance.now() - started, scale);
    // `repaintKey` is read only as a dependency: its change alone must repaint.
  }, [canvasRef, timeline, timeSec, assets, scale, onPainted, repaintKey]);
}
