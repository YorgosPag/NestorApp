'use client';

/**
 * ADR-957 §3.27 — what the frame editor draws over the preview: the outline of a hovered layer, the selected box with
 * its 8 handles, and the snap guides of a drag. HTML boxes placed in frame fractions (`useFractionalPlacement` — no
 * inline style), so a handle stays 8 CSS px at any preview size and is a real pointer target.
 *
 * 🔑 Handles are pointer targets only (`aria-hidden`): the keyboard alternative of every drag is the arrows on the
 *   selected layer plus the X/Y/W/H fields of the panel (WCAG 2.5.7) — never a tab stop per handle.
 * 🔑 ADR-957 §3.30 Π6: a turned layer's frame turns WITH it — one group placed at the unturned box and turned about
 *   its centre (CSS px ⇒ the same square-space turn the painter makes); outline, handles and the turn handle live in
 *   the group's own fractions. The turn handle is a stalk above the middle of the top edge (Canva · CapCut — also a
 *   good touch target). Its keyboard alternative: `[` / `]` and the angle field of the panel (WCAG 2.5.7).
 * 🔑 The angle readout is NOT in the turned group: it sits unturned at the box centre, so it never reads upside down.
 *
 * @module components/video-composer/frame-edit/SelectionFrame
 */

import { useRef, type PointerEvent, type ReactNode } from 'react';

import { useElementCursor } from '@/hooks/layout/useElementCursor';
import { useFractionalPlacement } from '@/hooks/layout/useFractionalPlacement';
import type { PointerDragElementHandlers } from '@/hooks/gestures/usePointerDrag';
import { resizeCursorFor } from '@/lib/cursor/resize-cursor';
import { radToDeg } from '@/lib/geometry/angle';
import { BOX_HANDLES, handlePoint, type BoxHandle, type SnapGuide, type TimelineBox } from '@/lib/media/video-composer';
import { cn } from '@/lib/utils';

/** The group's own space: handles and outline are placed in fractions of the (unturned) box. */
const UNIT_BOX: TimelineBox = { x: 0, y: 0, w: 1, h: 1 };

/** The layer's own space on the frame: its unturned box, turned about its centre (`rotation` radians, clockwise). */
function TurnedGroup({ box, rotation, children }: {
  readonly box: TimelineBox;
  readonly rotation: number;
  readonly children: ReactNode;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const rotateDeg = rotation === 0 ? undefined : radToDeg(rotation);
  useFractionalPlacement(ref, { start: box.x, width: box.w, top: box.y, height: box.h, rotateDeg });
  return (
    <span ref={ref} data-frame-group="" className="pointer-events-none absolute block">
      {children}
    </span>
  );
}

function GroupOutline({ variant }: { readonly variant: 'hover' | 'selected' }) {
  return (
    <span
      aria-hidden="true"
      className={cn('pointer-events-none absolute inset-0 block border-primary', variant === 'hover' ? 'border' : 'border-2')}
    />
  );
}

/** An outline of a box of the frame, turned with its layer. */
export function FrameBoxOutline({ box, rotation = 0, variant }: {
  readonly box: TimelineBox;
  readonly rotation?: number;
  readonly variant: 'hover' | 'selected';
}) {
  return (
    <TurnedGroup box={box} rotation={rotation}>
      <GroupOutline variant={variant} />
    </TurnedGroup>
  );
}

interface HandleProps {
  readonly handle: BoxHandle;
  readonly onPointerDown: (event: PointerEvent<HTMLElement>, handle: BoxHandle) => void;
  readonly handlers: PointerDragElementHandlers;
}

/**
 * A resize handle. Its cursor turns WITH the layer (ADR-957 §3.30): on a layer turned 30° the «top» handle drags at 30°,
 * so the cursor is the one SSoT `resizeCursorFor` at that continuous angle — a PNG data-URL, set through a ref
 * (`useElementCursor`, never an inline style), the nearest native cursor always kept as fallback.
 */
function ResizeHandle({ handle, rotation, onPointerDown, handlers }: HandleProps & { readonly rotation: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const at = handlePoint(UNIT_BOX, handle);
  useFractionalPlacement(ref, { start: at.x, top: at.y });
  useElementCursor(ref, resizeCursorFor(handle, { rotationRad: rotation }));
  return (
    <span
      ref={ref}
      aria-hidden="true"
      data-frame-handle={handle}
      className="pointer-events-auto absolute block h-2 w-2 -translate-x-1/2 -translate-y-1/2 border border-primary bg-background"
      onPointerDown={(event) => {
        // The handle's own drag: the frame under it must not start a move.
        event.stopPropagation();
        onPointerDown(event, handle);
      }}
      {...handlers}
    />
  );
}

interface TurnHandleProps {
  readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  readonly handlers: PointerDragElementHandlers;
}

/** The stalk above the middle of the top edge and its knob — the pointer target of a turn. */
function TurnHandle({ onPointerDown, handlers }: TurnHandleProps) {
  return (
    <span aria-hidden="true" className="absolute bottom-full left-1/2 flex -translate-x-1/2 flex-col items-center">
      <span
        data-frame-turn-handle=""
        className="pointer-events-auto block h-3 w-3 cursor-grab rounded-full border border-primary bg-background active:cursor-grabbing"
        onPointerDown={(event) => {
          event.stopPropagation();
          onPointerDown(event);
        }}
        {...handlers}
      />
      <span className="block h-4 w-px bg-primary" />
    </span>
  );
}

/**
 * The angle while turning, unturned at the box centre (never upside down). Painted with the design system's tooltip pair
 * (`bg-popover` + `text-popover-foreground` + `shadow-md`, `ui/tooltip`): a surface token is never used as ink (CHECK 3.38).
 */
function TurnReadout({ box, text }: { readonly box: TimelineBox; readonly text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useFractionalPlacement(ref, { start: box.x + box.w / 2, top: box.y + box.h / 2 });
  return (
    <span
      ref={ref}
      aria-hidden="true"
      data-frame-turn-readout=""
      className="pointer-events-none absolute block -translate-x-1/2 -translate-y-1/2 rounded bg-popover px-1 text-xs tabular-nums text-popover-foreground shadow-md"
    >
      {text}
    </span>
  );
}

export interface SelectionFrameProps {
  readonly box: TimelineBox;
  /** Turn of the layer on screen, radians clockwise; absent = 0. */
  readonly rotation?: number;
  readonly onHandlePointerDown: HandleProps['onPointerDown'];
  readonly onTurnPointerDown: TurnHandleProps['onPointerDown'];
  /** While turning: the readout (e.g. «45°»), else `null`. */
  readonly turnReadout: string | null;
  readonly handlers: PointerDragElementHandlers;
}

export function SelectionFrame(props: SelectionFrameProps) {
  const { box, rotation = 0, onHandlePointerDown, onTurnPointerDown, turnReadout, handlers } = props;
  return (
    <>
      <TurnedGroup box={box} rotation={rotation}>
        <GroupOutline variant="selected" />
        {BOX_HANDLES.map((handle) => (
          <ResizeHandle key={handle} handle={handle} rotation={rotation} onPointerDown={onHandlePointerDown} handlers={handlers} />
        ))}
        <TurnHandle onPointerDown={onTurnPointerDown} handlers={handlers} />
      </TurnedGroup>
      {turnReadout !== null ? <TurnReadout box={box} text={turnReadout} /> : null}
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
