'use client';

/**
 * ADR-957 §3.27 — a pointer gesture on the frame: press ⇒ hit-test and select (or a handle of the selection) ⇒ drag
 * (`frame-edit-session`, snapped) ⇒ ONE committed change at pointerup, nothing at cancel (Esc · lost capture).
 *
 * 🔑 The press decides (`beginEdit`): while playing it pauses first and then edits the frame the person clicked;
 *   inside a scene transition it refuses (a wipe may clip the box — `isInSceneTransition`).
 * 🔑 The frame rect, snap lines and threshold are taken ONCE at the press: what the box snaps to does not move
 *   under the pointer. Ctrl/Cmd suspends snapping while held (Figma).
 * 🔑 The preview lives in a ref as well as in state: `onEnd` reads the last frame of THIS gesture, never a stale render.
 *
 * @module components/video-composer/frame-edit/use-frame-edit-gesture
 */

import { useRef, useState, type PointerEvent, type RefObject } from 'react';

import { usePointerDrag, type PointerDrag } from '@/hooks/gestures/usePointerDrag';
import type { VideoPlatformId } from '@/config/video-platform-specs';
import {
  frameAspect,
  framePointAt,
  gestureFrameAt,
  hitTestLayer,
  layerEditKey,
  snapLinesAt,
  type BoxHandle,
  type FrameEditGesture,
  type GestureFrame,
  type LayerEdit,
  type LayerOnScreen,
  type SnapLines,
  type VideoTimeline,
} from '@/lib/media/video-composer';

/** Snap distance in CSS pixels of the preview — feels the same at any preview size. */
const SNAP_CSS_PX = 6;

export type FrameDragArg = { readonly kind: 'move' } | { readonly kind: 'resize'; readonly handle: BoxHandle };

export const keyOfLayerOnScreen = (on: LayerOnScreen): string => layerEditKey(on.sceneId, on.layer.id);

export interface FrameEditGestureInput {
  readonly rootRef: RefObject<HTMLElement | null>;
  readonly timeline: VideoTimeline;
  readonly timeSec: number;
  readonly platforms: readonly VideoPlatformId[];
  readonly selected: LayerOnScreen | null;
  /** The press: may it edit? (pauses a playing player; `false` inside a scene transition). */
  readonly beginEdit: () => boolean;
  readonly onSelect: (key: string | null) => void;
  readonly onCommit: (key: string, edit: LayerEdit) => void;
}

interface DragContext {
  readonly key: string;
  readonly gesture: FrameEditGesture;
  readonly rect: DOMRect;
  readonly lines: SnapLines;
  readonly threshold: number;
  readonly aspect: number;
}

function pressedTarget(input: FrameEditGestureInput, arg: FrameDragArg, at: { x: number; y: number }) {
  if (arg.kind === 'resize') return input.selected;
  return hitTestLayer(input.timeline, input.timeSec, at);
}

function startDrag(input: FrameEditGestureInput, event: PointerEvent<HTMLElement>, arg: FrameDragArg): DragContext | null {
  const root = input.rootRef.current;
  if (!root || !input.beginEdit()) return null;
  const rect = root.getBoundingClientRect();
  const from = framePointAt(rect, event.clientX, event.clientY);
  const target = pressedTarget(input, arg, from);
  if (!target) {
    input.onSelect(null);
    return null;
  }
  const key = keyOfLayerOnScreen(target);
  input.onSelect(key);
  const gesture: FrameEditGesture =
    arg.kind === 'resize' ? { kind: 'resize', target, from, handle: arg.handle } : { kind: 'move', target, from };
  const exclude = { sceneId: target.sceneId, layerId: target.layer.id };
  const lines = snapLinesAt({ timeline: input.timeline, timeSec: input.timeSec, platforms: input.platforms, exclude });
  const threshold = SNAP_CSS_PX / Math.max(1, Math.min(rect.width, rect.height));
  return { key, gesture, rect, lines, threshold, aspect: frameAspect(input.timeline) };
}

export interface FrameEditGestureApi {
  readonly drag: PointerDrag<FrameDragArg>;
  /** The gesture in progress (box on screen · snap guides · proposed change), or `null`. */
  readonly preview: GestureFrame | null;
}

export function useFrameEditGesture(input: FrameEditGestureInput): FrameEditGestureApi {
  const [preview, setPreview] = useState<GestureFrame | null>(null);
  const last = useRef<GestureFrame | null>(null);
  const latest = useRef(input);
  latest.current = input;

  const drag = usePointerDrag<DragContext, FrameDragArg>({
    onStart: (event, arg) => startDrag(latest.current, event, arg),
    onMove: (ctx, _delta, event) => {
      const to = framePointAt(ctx.rect, event.clientX, event.clientY);
      const suspended = event.ctrlKey || event.metaKey;
      const frame = gestureFrameAt(ctx.gesture, to, {
        lines: suspended ? null : ctx.lines,
        threshold: ctx.threshold,
        aspect: ctx.aspect,
        shift: event.shiftKey,
        alt: event.altKey,
      });
      last.current = frame;
      setPreview(frame);
    },
    onEnd: (ctx, outcome) => {
      const frame = last.current;
      last.current = null;
      setPreview(null);
      // A press without a move proposes nothing: a click selects, it never records a step.
      if (outcome === 'commit' && frame) latest.current.onCommit(ctx.key, frame.edit);
    },
  });
  return { drag, preview };
}
