'use client';

/**
 * ADR-957 §3.17 — the FILMSTRIP under the preview scrubber: a time-aligned strip of thumbnails (Premiere · Final Cut ·
 * YouTube Studio), and beyond them:
 * - each tile shows the frame AT REST nearest to its slice (`filmstripFrames`) — never half a fade;
 * - every scene cut is a visible gap in the strip;
 * - hovering shows the EXACT frame under the pointer, painted by THE renderer, with its time (YouTube shows the
 *   nearest storyboard sprite);
 * - press or drag seeks, frame-exact.
 *
 * 🔑 `aria-hidden`: a pointer aid. Keyboard and screen-reader users have the scrubber (the slider) and ↑/↓ (previous /
 *   next scene cut) — the same positions, in an accessible form.
 * 🔑 Pointer-rate work (hover, drag) never touches React state: the preview is positioned and painted imperatively,
 *   once per animation frame and only when the frame under the pointer changes (spirit of ADR-040).
 *
 * @module components/video-composer/TimelineFilmstrip
 */

import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react';

import { useElementSize } from '@/hooks/media/useElementSize';
import { useFilmstrip } from '@/hooks/media/useFilmstrip';
import { timelineFrameCount, timelineGeometry, type TimelineAssets, type VideoTimeline } from '@/lib/media/video-composer';

import { useFilmstripPointer, type FilmstripPointerRefs } from './filmstrip-pointer';

/** Strip height in css px — the `h-12` class below (the tile size follows it). */
const STRIP_HEIGHT_CSS_PX = 48;
/** Hover preview height in css px — the `h-32` class below. */
const PREVIEW_HEIGHT_CSS_PX = 128;
/** Width measurement step (css px): a resize repaints the strip only when it crosses a step. */
const STRIP_WIDTH_STEP_PX = 8;

export interface TimelineFilmstripProps {
  readonly timeline: VideoTimeline;
  readonly assets: TimelineAssets;
  /** The frame on screen (the strip's playhead). */
  readonly frame: number;
  readonly onSeekFrame: (frame: number) => void;
}

export function TimelineFilmstrip({ timeline, assets, frame, onSeekFrame }: TimelineFilmstripProps) {
  const strip = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLSpanElement>(null);
  const previewCanvas = useRef<HTMLCanvasElement>(null);
  const previewTime = useRef<HTMLSpanElement>(null);
  // Σταθερή ταυτότητα: οι χειριστές του δείκτη εξαρτώνται από αυτό.
  const refs = useMemo<FilmstripPointerRefs>(
    () => ({ strip, preview, previewCanvas, previewTime }),
    [],
  );
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playheadRef = useRef<HTMLSpanElement>(null);
  const { width } = useElementSize(refs.strip, STRIP_WIDTH_STEP_PX);
  useFilmstrip(canvasRef, { timeline, assets, width, height: STRIP_HEIGHT_CSS_PX });
  // Ίδια αντιστοίχιση με τον scrubber και τα κενά κοπής: το καρέ f αρχίζει στο f / frameCount του πλάτους.
  usePlayheadPosition(playheadRef, frame / timelineFrameCount(timeline), width);
  const handlers = useFilmstripPointer(refs, { timeline, assets, onSeekFrame });
  const previewSize = usePreviewCanvasSize(timeline);

  return (
    <div ref={refs.strip} aria-hidden className="relative h-12 w-full cursor-pointer touch-none select-none" {...handlers}>
      <canvas ref={canvasRef} className="block h-full w-full rounded-sm bg-muted" />
      <span ref={playheadRef} className="pointer-events-none absolute inset-y-0 left-0 w-0.5 bg-foreground" />
      <span
        ref={refs.preview}
        hidden
        className="pointer-events-none absolute bottom-full left-0 z-10 mb-2 flex-col items-center gap-1 rounded-md bg-popover p-1 shadow-md [&:not([hidden])]:flex"
      >
        <canvas ref={refs.previewCanvas} width={previewSize.width} height={previewSize.height} className="block h-32 w-auto rounded-sm" />
        <span ref={refs.previewTime} className="font-mono text-xs tabular-nums text-popover-foreground" />
      </span>
    </div>
  );
}

/** The playhead line follows the frame — moved imperatively (a continuous position is not a class). */
function usePlayheadPosition(ref: RefObject<HTMLSpanElement | null>, ratio: number, width: number): void {
  useLayoutEffect(() => {
    const line = ref.current;
    if (!line) return;
    line.style.transform = `translateX(calc(${Math.min(Math.max(ratio, 0), 1) * width}px - 50%))`;
  }, [ref, ratio, width]);
}

/** Intrinsic pixel size of the hover preview: `PREVIEW_HEIGHT_CSS_PX` × device pixels, the profile's aspect. */
function usePreviewCanvasSize(timeline: VideoTimeline): { readonly width: number; readonly height: number } {
  return useMemo(() => {
    const geometry = timelineGeometry(timeline);
    const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
    const height = Math.round(PREVIEW_HEIGHT_CSS_PX * dpr);
    return { width: Math.max(1, Math.round((height * geometry.width) / geometry.height)), height };
  }, [timeline]);
}
