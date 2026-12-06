'use client';

/**
 * ADR-957 §3.21 — editing a box on a lane, by pointer and by keyboard. Both paths end in the SAME pure algebra
 * (`dragEdit` · `nudgeEdit`, `timeline-lane-geometry`) and emit the SAME proposal: `onItemChange(item, change)`.
 * A drag emits a proposal on every move (the consumer previews it live) and `onItemChangeEnd(item)` ONCE on release —
 * the consumer's ONE undo step (§3.27, the doctrine of `NumericField.onCommit`, ADR-706). A key press is a whole
 * gesture: its proposal is followed at once by `onItemChangeEnd`.
 *
 * Pointer: press on the box = move it; press on one of its edge handles (`data-lane-edge`) = trim that edge; press on a
 * consumer's own target inside the box (`data-lane-ignore`, e.g. a fade handle) = nothing here. The delta is
 * measured from where the drag began (no drift), snapped to `snapTargetsSec` within `LANE_SNAP_PX`, and emitted only when
 * the result changes (a frame-grid result does not change on every pointer move).
 * Keyboard: ← → ±1 frame · Shift ±1 s · `[` / `]` pick the start / end edge · Esc back to the whole box.
 *
 * @module components/video-composer/lanes/use-lane-item-edit
 */

import { useCallback, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';

import { usePointerDrag } from '@/hooks/gestures/usePointerDrag';

import {
  dragEdit,
  nudgeEdit,
  secPerPx,
  type LaneEdge,
  type LaneItemChange,
  type TimelineLaneItem,
} from './timeline-lane-geometry';

/** Snap distance in css px — the same feel at every zoom. */
export const LANE_SNAP_PX = 8;

export interface LaneItemEditOptions<T extends TimelineLaneItem> {
  readonly laneRef: RefObject<HTMLElement | null>;
  readonly durationSec: number;
  readonly fps: number;
  readonly snapTargetsSec?: readonly number[];
  readonly onItemChange?: (item: T, change: LaneItemChange) => void;
  /** The gesture that emitted `onItemChange` ended (release · cancel · one key press) — after at least one change. */
  readonly onItemChangeEnd?: (item: T) => void;
  /** Called after a keyboard edit or edge pick — the lane speaks it through its live region. */
  readonly onAnnounce?: (item: T, event: LaneEditAnnouncement) => void;
}

export type LaneEditAnnouncement =
  | { readonly kind: 'edge'; readonly edge: LaneEdge }
  | { readonly kind: 'change'; readonly change: LaneItemChange };

export interface LaneItemHandlers {
  readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerMove: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerUp: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerCancel: (event: PointerEvent<HTMLElement>) => void;
  readonly onLostPointerCapture: (event: PointerEvent<HTMLElement>) => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}

interface DragContext<T extends TimelineLaneItem> {
  readonly item: T;
  readonly secPerPixel: number;
  readonly toleranceSec: number;
  readonly edge: LaneEdge;
  readonly from: Pick<TimelineLaneItem, 'startSec' | 'endSec'>;
  last: LaneItemChange | null;
}

const NO_TARGETS: readonly number[] = [];
const EDGE_KEYS: Readonly<Record<string, LaneEdge>> = { '[': 'start', ']': 'end', Escape: 'move' };

function edgeUnder(target: EventTarget): LaneEdge {
  const handle = target instanceof Element ? target.closest('[data-lane-edge]') : null;
  const edge = handle?.getAttribute('data-lane-edge');
  return edge === 'start' || edge === 'end' ? edge : 'move';
}

/** A consumer's own pointer target inside a box (e.g. a fade handle) — the box does not start a drag from it. */
function isIgnored(target: EventTarget): boolean {
  return target instanceof Element && target.closest('[data-lane-ignore]') !== null;
}

function sameChange(a: LaneItemChange | null, b: LaneItemChange): boolean {
  return a !== null && a.startSec === b.startSec && a.endSec === b.endSec && a.edge === b.edge;
}

/** The pointer path: press → capture → emit changes while dragging → release (the ONE drag, `usePointerDrag`). */
function useLaneDrag<T extends TimelineLaneItem>(options: LaneItemEditOptions<T>) {
  const { laneRef, durationSec, fps, snapTargetsSec = NO_TARGETS, onItemChange, onItemChangeEnd } = options;
  return usePointerDrag<DragContext<T>, T>({
    onStart: (event, item) => {
      const lane = laneRef.current;
      if (!onItemChange || !lane || isIgnored(event.target)) return null;
      const width = lane.getBoundingClientRect().width;
      return {
        item,
        secPerPixel: secPerPx(1, width, durationSec),
        toleranceSec: secPerPx(LANE_SNAP_PX, width, durationSec),
        edge: edgeUnder(event.target),
        from: { startSec: item.startSec, endSec: item.endSec },
        last: null,
      };
    },
    onMove: (state, { dx }) => {
      if (!onItemChange) return;
      const change = dragEdit(state.from, state.edge, dx * state.secPerPixel, {
        durationSec, fps, snapTargetsSec, snapToleranceSec: state.toleranceSec,
      });
      const unchanged = state.last === null && change.startSec === state.from.startSec && change.endSec === state.from.endSec;
      if (unchanged || sameChange(state.last, change)) return;
      state.last = change;
      onItemChange(state.item, change);
    },
    // A cancelled drag ends the gesture too: what the lane shows is what was previewed, so that is what is recorded.
    onEnd: (state) => {
      if (state.last !== null) onItemChangeEnd?.(state.item);
    },
  });
}

/** The keyboard path: the edge picked per box, nudges, announcements. */
function useLaneKeyboard<T extends TimelineLaneItem>(options: LaneItemEditOptions<T>) {
  const [picked, setPicked] = useState<{ readonly id: string; readonly edge: LaneEdge } | null>(null);
  const { durationSec, fps, onItemChange, onItemChangeEnd, onAnnounce } = options;
  const edgeOf = useCallback((id: string): LaneEdge => (picked?.id === id ? picked.edge : 'move'), [picked]);

  const onKey = useCallback((item: T, event: KeyboardEvent<HTMLElement>) => {
    if (!onItemChange || event.altKey || event.ctrlKey || event.metaKey) return;
    const pickedEdge = EDGE_KEYS[event.key];
    if (pickedEdge) {
      event.preventDefault();
      setPicked({ id: item.id, edge: pickedEdge });
      onAnnounce?.(item, { kind: 'edge', edge: pickedEdge });
      return;
    }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const change = nudgeEdit(item, edgeOf(item.id), event.key === 'ArrowLeft' ? -1 : 1, event.shiftKey, { durationSec, fps });
    if (change.startSec === item.startSec && change.endSec === item.endSec) return;
    onItemChange(item, change);
    onItemChangeEnd?.(item);
    onAnnounce?.(item, { kind: 'change', change });
  }, [durationSec, fps, onItemChange, onItemChangeEnd, onAnnounce, edgeOf]);

  return { edgeOf, onKey };
}

/** Handlers for each box of a lane + the edge currently picked (by keyboard) for a box. */
export function useLaneItemEdit<T extends TimelineLaneItem>(options: LaneItemEditOptions<T>) {
  const { begin, handlers } = useLaneDrag(options);
  const { edgeOf, onKey } = useLaneKeyboard(options);
  const handlersFor = useCallback((item: T): LaneItemHandlers => ({
    ...handlers,
    onPointerDown: (event) => begin(event, item),
    onKeyDown: (event) => onKey(item, event),
  }), [begin, handlers, onKey]);
  return { handlersFor, edgeOf };
}
