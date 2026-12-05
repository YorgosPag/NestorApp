'use client';

/**
 * ADR-957 §3.17 — the filmstrip's pointer: hover preview (exact frame + time) and press/drag to seek.
 *
 * Everything here runs at pointer rate and stays out of React state: the preview box is moved with a transform and
 * painted once per animation frame, only when the frame under the pointer changes (spirit of ADR-040). Pointer
 * capture keeps a drag seeking even when the pointer leaves the strip.
 *
 * @module components/video-composer/filmstrip-pointer
 */

import { useCallback, useEffect, useMemo, useRef, type PointerEvent, type RefObject } from 'react';

import { paintFilmstripPreview } from '@/hooks/media/useFilmstrip';
import { formatMediaClock } from '@/lib/media/media-clock';
import {
  frameAtRatio,
  frameTimeSec,
  timelineFrameCount,
  type TimelineAssets,
  type VideoTimeline,
} from '@/lib/media/video-composer';

import { ratioAtClientX } from './lanes/timeline-lane-geometry';

export interface FilmstripPointerRefs {
  readonly strip: RefObject<HTMLDivElement | null>;
  readonly preview: RefObject<HTMLSpanElement | null>;
  readonly previewCanvas: RefObject<HTMLCanvasElement | null>;
  readonly previewTime: RefObject<HTMLSpanElement | null>;
}

export interface FilmstripPointerSource {
  readonly timeline: VideoTimeline;
  readonly assets: TimelineAssets;
  readonly onSeekFrame: (frame: number) => void;
}

interface PointerHandlers {
  readonly onPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
  readonly onPointerMove: (event: PointerEvent<HTMLDivElement>) => void;
  readonly onPointerUp: (event: PointerEvent<HTMLDivElement>) => void;
  readonly onPointerLeave: () => void;
}

interface StripPoint {
  readonly frame: number;
  readonly x: number;
  readonly width: number;
}

function pointOn(strip: HTMLElement, clientX: number, frameCount: number): StripPoint {
  const rect = strip.getBoundingClientRect();
  const x = clientX - rect.left;
  return { frame: frameAtRatio(ratioAtClientX(rect, clientX), frameCount), x, width: rect.width };
}

/** Moves the preview box over the pointer, kept inside the strip. */
function placePreview(preview: HTMLElement, point: StripPoint): void {
  preview.hidden = false;
  const boxWidth = preview.offsetWidth;
  const left = Math.min(Math.max(point.x - boxWidth / 2, 0), Math.max(0, point.width - boxWidth));
  preview.style.transform = `translateX(${left}px)`;
}

/** The hover preview: placed at once, painted at most once per animation frame and only for a new frame. */
function usePreviewPainter(refs: FilmstripPointerRefs, source: FilmstripPointerSource) {
  const shown = useRef(-1);
  const pending = useRef<{ handle: number; frame: number } | null>(null);
  const { timeline, assets } = source;
  useEffect(() => {
    shown.current = -1; // new timeline or assets ⇒ the shown picture is stale
    return () => {
      if (pending.current) cancelAnimationFrame(pending.current.handle);
      pending.current = null;
    };
  }, [timeline, assets]);

  const paint = useCallback(
    (frame: number) => {
      if (frame === shown.current) return;
      if (pending.current) {
        pending.current.frame = frame;
        return;
      }
      const job = { handle: 0, frame };
      job.handle = requestAnimationFrame(() => {
        pending.current = null;
        const canvas = refs.previewCanvas.current;
        if (!canvas) return;
        paintFilmstripPreview(canvas, timeline, assets, job.frame);
        shown.current = job.frame;
        if (refs.previewTime.current) refs.previewTime.current.textContent = formatMediaClock(frameTimeSec(timeline, job.frame));
      });
      pending.current = job;
    },
    [refs, timeline, assets],
  );
  return paint;
}

export function useFilmstripPointer(refs: FilmstripPointerRefs, source: FilmstripPointerSource): PointerHandlers {
  const dragging = useRef(false);
  const paint = usePreviewPainter(refs, source);
  const { timeline, onSeekFrame } = source;
  const frameCount = timelineFrameCount(timeline);

  const track = useCallback(
    (clientX: number) => {
      const strip = refs.strip.current;
      if (!strip) return;
      const point = pointOn(strip, clientX, frameCount);
      if (refs.preview.current) placePreview(refs.preview.current, point);
      paint(point.frame);
      if (dragging.current) onSeekFrame(point.frame);
    },
    [refs, frameCount, paint, onSeekFrame],
  );

  return useMemo(
    () => ({
      onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
        if (event.button !== 0) return;
        dragging.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        track(event.clientX);
      },
      onPointerMove: (event: PointerEvent<HTMLDivElement>) => track(event.clientX),
      onPointerUp: (event: PointerEvent<HTMLDivElement>) => {
        dragging.current = false;
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
      },
      onPointerLeave: () => {
        if (!dragging.current && refs.preview.current) refs.preview.current.hidden = true;
      },
    }),
    [track, refs],
  );
}
