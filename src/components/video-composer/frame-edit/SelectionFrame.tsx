'use client';

/**
 * ADR-957 §3.27 — what the frame editor draws over the preview: the outline of a hovered layer, the selected box with
 * its 8 handles, and the snap guides of a drag. HTML boxes placed in frame fractions (`useFractionalPlacement` — no
 * inline style), so a handle stays 8 CSS px at any preview size and is a real pointer target.
 *
 * 🔑 Handles are pointer targets only (`aria-hidden`): the keyboard alternative of every drag is the arrows on the
 *   selected layer plus the X/Y/W/H fields of the panel (WCAG 2.5.7) — never a tab stop per handle.
 *
 * @module components/video-composer/frame-edit/SelectionFrame
 */

import { useRef, type PointerEvent } from 'react';

import { useFractionalPlacement } from '@/hooks/layout/useFractionalPlacement';
import type { PointerDragElementHandlers } from '@/hooks/gestures/usePointerDrag';
import { BOX_HANDLES, handlePoint, type BoxHandle, type SnapGuide, type TimelineBox } from '@/lib/media/video-composer';
import { cn } from '@/lib/utils';

const HANDLE_CURSOR: Readonly<Record<BoxHandle, string>> = {
  nw: 'cursor-nwse-resize',
  se: 'cursor-nwse-resize',
  ne: 'cursor-nesw-resize',
  sw: 'cursor-nesw-resize',
  n: 'cursor-ns-resize',
  s: 'cursor-ns-resize',
  e: 'cursor-ew-resize',
  w: 'cursor-ew-resize',
};

/** An outline of a box of the frame. */
export function FrameBoxOutline({ box, variant }: { readonly box: TimelineBox; readonly variant: 'hover' | 'selected' }) {
  const ref = useRef<HTMLSpanElement>(null);
  useFractionalPlacement(ref, { start: box.x, width: box.w, top: box.y, height: box.h });
  return (
    <span
      ref={ref}
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute block border-primary',
        variant === 'hover' ? 'border' : 'border-2',
      )}
    />
  );
}

interface HandleProps {
  readonly handle: BoxHandle;
  readonly box: TimelineBox;
  readonly onPointerDown: (event: PointerEvent<HTMLElement>, handle: BoxHandle) => void;
  readonly handlers: PointerDragElementHandlers;
}

function ResizeHandle({ handle, box, onPointerDown, handlers }: HandleProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const at = handlePoint(box, handle);
  useFractionalPlacement(ref, { start: at.x, top: at.y });
  return (
    <span
      ref={ref}
      aria-hidden="true"
      data-frame-handle={handle}
      className={cn(
        'absolute block h-2 w-2 -translate-x-1/2 -translate-y-1/2 border border-primary bg-background',
        HANDLE_CURSOR[handle],
      )}
      onPointerDown={(event) => {
        // The handle's own drag: the frame under it must not start a move.
        event.stopPropagation();
        onPointerDown(event, handle);
      }}
      {...handlers}
    />
  );
}

export interface SelectionFrameProps {
  readonly box: TimelineBox;
  readonly onHandlePointerDown: HandleProps['onPointerDown'];
  readonly handlers: PointerDragElementHandlers;
}

export function SelectionFrame({ box, onHandlePointerDown, handlers }: SelectionFrameProps) {
  return (
    <>
      <FrameBoxOutline box={box} variant="selected" />
      {BOX_HANDLES.map((handle) => (
        <ResizeHandle key={handle} handle={handle} box={box} onPointerDown={onHandlePointerDown} handlers={handlers} />
      ))}
    </>
  );
}

/** A snap guide across the whole frame: vertical for `x`, horizontal for `y`. */
export function SnapGuideLine({ guide }: { readonly guide: SnapGuide }) {
  const ref = useRef<HTMLSpanElement>(null);
  const vertical = guide.axis === 'x';
  useFractionalPlacement(
    ref,
    vertical ? { start: guide.at, top: 0, height: 1 } : { start: 0, width: 1, top: guide.at },
  );
  return (
    <span
      ref={ref}
      aria-hidden="true"
      className={cn('pointer-events-none absolute block border-accent', vertical ? 'border-l' : 'border-t')}
    />
  );
}
