'use client';

/**
 * ADR-957 §3.27 — the frame editor, OVER the preview canvas (in `PlayerStage.overlay`, the canvas's exact box): click a
 * layer to select it, drag to move, drag a handle to resize, double-click / Enter to type its text in place.
 *
 * 🔑 It edits only a still frame: a press while playing pauses first and edits the frame that was clicked; inside a
 *   scene transition it refuses and says why (a wipe may clip the box).
 * 🔑 Keyboard (focusable group; keys it does not consume bubble to the player region): Tab/Shift+Tab walk the layers
 *   and LEAVE at the end (no trap) · arrows nudge · `[` / `]` turn ±1° (Shift ±15°, ADR-957 §3.30) · Enter types · Esc cancels a drag, else deselects
 *   (`frame-edit-keys`). The selection, its geometry and (when turned) its angle are announced in a
 *   polite live region — once a gesture ends, never per frame.
 * 🔑 Geometry comes from `layersOnScreenAt` — exactly what the painter paints and the preflight checks.
 *
 * @module components/video-composer/frame-edit/LayerEditOverlay
 */

import { useCallback, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';

import type { VideoPlatformId } from '@/config/video-platform-specs';
import { useSizeObserver } from '@/hooks/media/useElementSize';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { radToDeg } from '@/lib/geometry/angle';
import {
  boxToOutputPixels,
  cycleLayerOnScreen,
  framePointAt,
  hitTestLayer,
  isInSceneTransition,
  layersOnScreenAt,
  nudgeLayerEdit,
  timelineGeometry,
  turnLayerEdit,
  type LayerOnScreen,
  type VideoTimeline,
} from '@/lib/media/video-composer';

import type { LayerEditsController } from '../editor/use-layer-edits';
import { consumeFrameEditEscape, frameEditKeyAction } from './frame-edit-keys';
import { InlineTextEditor } from './InlineTextEditor';
import { FrameBoxOutline, SelectionFrame, SnapGuideLine } from './SelectionFrame';
import { keyOfLayerOnScreen, useFrameEditGesture } from './use-frame-edit-gesture';

export interface LayerEditOverlayProps {
  /** The edited timeline (layer edits applied) — what the person sees and drags. */
  readonly timeline: VideoTimeline;
  readonly timeSec: number;
  readonly playing: boolean;
  readonly onPause: () => void;
  /** Platforms whose safe zones are snap targets. */
  readonly platforms: readonly VideoPlatformId[];
  readonly edits: LayerEditsController;
  readonly layerName: (on: LayerOnScreen) => string;
}

function useFrameHeight(ref: RefObject<HTMLElement | null>): number {
  const [height, setHeight] = useState(0);
  const onSize = useCallback((_width: number, next: number) => setHeight(next), []);
  useSizeObserver(ref, onSize);
  return height;
}

interface FrameState {
  readonly onScreen: readonly LayerOnScreen[];
  readonly inTransition: boolean;
  readonly selected: LayerOnScreen | null;
}

function useFrameState({ timeline, timeSec, playing, edits }: LayerEditOverlayProps): FrameState {
  const onScreen = useMemo(() => layersOnScreenAt(timeline, timeSec), [timeline, timeSec]);
  const inTransition = useMemo(() => isInSceneTransition(timeline, timeSec), [timeline, timeSec]);
  const { selectedKey } = edits.state;
  const selected =
    playing || inTransition || selectedKey === null
      ? null
      : onScreen.find((on) => keyOfLayerOnScreen(on) === selectedKey) ?? null;
  return { onScreen, inTransition, selected };
}

/**
 * The polite live region's text: the selected layer, its geometry and — only when it is turned — its angle (ADR-957
 * §3.30). Built from the COMMITTED `selected`, never the gesture preview: a drag or a turn is announced once, at its end,
 * not on every frame of the move.
 */
function frameAnnouncement(
  selected: LayerOnScreen | null,
  timeline: VideoTimeline,
  layerName: (on: LayerOnScreen) => string,
  t: ReturnType<typeof useTranslation>['t'],
): string {
  if (!selected) return t('media.frameEdit.deselected');
  const parts = [
    t('media.frameEdit.selected', { name: layerName(selected) }),
    t('media.frameEdit.geometry', boxToOutputPixels(selected.box, timelineGeometry(timeline))),
  ];
  if (selected.rotation !== 0) parts.push(t('media.frameEdit.turned', { deg: Math.round(radToDeg(selected.rotation) * 10) / 10 }));
  return parts.join('. ');
}

function useFrameKeyboard(props: LayerEditOverlayProps, frame: FrameState, cancelDrag: () => boolean) {
  const { timeline, edits, playing } = props;
  const { onScreen, inTransition, selected } = frame;
  return (event: KeyboardEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget) return;
    const deselect = () => {
      if (selected === null) return false;
      edits.select(null);
      return true;
    };
    if (consumeFrameEditEscape(event, () => cancelDrag() || deselect())) return;
    const action = frameEditKeyAction(event, { hasSelection: selected !== null, selectionIsText: selected?.layer.kind === 'text' });
    if (action === null || playing || inTransition) return;
    if (action.kind === 'cycle') {
      const next = cycleLayerOnScreen(onScreen, selected ? keyOfLayerOnScreen(selected) : null, action.step, keyOfLayerOnScreen, false);
      edits.select(next ? keyOfLayerOnScreen(next) : null);
      if (next) event.preventDefault();
      return;
    }
    event.preventDefault();
    if (!selected) return;
    const key = keyOfLayerOnScreen(selected);
    if (action.kind === 'nudge') edits.edit(key, nudgeLayerEdit(selected, action.direction, timeline, action.shift));
    else if (action.kind === 'rotate') edits.edit(key, turnLayerEdit(selected, action.stepDeg));
    else edits.startTyping(key);
  };
}

interface OverlayPointer {
  readonly hovered: LayerOnScreen | undefined;
  readonly onPointerMove: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerLeave: () => void;
  readonly onDoubleClick: (event: { readonly clientX: number; readonly clientY: number }) => void;
}

/** Hover outline (a still frame only) and double-click ⇒ type. While dragging, moves belong to the drag. */
function useOverlayPointer(
  rootRef: RefObject<HTMLElement | null>,
  props: LayerEditOverlayProps,
  frame: FrameState,
  drag: ReturnType<typeof useFrameEditGesture>['drag'],
): OverlayPointer {
  const { timeline, timeSec, playing, edits } = props;
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const hitAt = (at: { readonly clientX: number; readonly clientY: number }) => {
    const root = rootRef.current;
    return root ? hitTestLayer(timeline, timeSec, framePointAt(root.getBoundingClientRect(), at.clientX, at.clientY)) : null;
  };
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    if (drag.isDragging()) return drag.handlers.onPointerMove(event);
    const hit = playing ? null : hitAt(event);
    setHoveredKey(hit ? keyOfLayerOnScreen(hit) : null);
  };
  const onDoubleClick = (at: { readonly clientX: number; readonly clientY: number }) => {
    const hit = frame.inTransition ? null : hitAt(at);
    if (hit?.layer.kind === 'text') edits.startTyping(keyOfLayerOnScreen(hit));
  };
  const hovered =
    hoveredKey !== null && !drag.isDragging() ? frame.onScreen.find((on) => keyOfLayerOnScreen(on) === hoveredKey) : undefined;
  return { hovered, onPointerMove, onPointerLeave: () => setHoveredKey(null), onDoubleClick };
}

export function LayerEditOverlay(props: LayerEditOverlayProps) {
  const { timeline, timeSec, playing, onPause, platforms, edits, layerName } = props;
  const { t } = useTranslation('files-media');
  const hintId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const frameHeightPx = useFrameHeight(rootRef);
  const frame = useFrameState(props);
  const { selected, inTransition } = frame;
  const [blockedAt, setBlockedAt] = useState<number | null>(null);

  const beginEdit = () => {
    if (playing) onPause();
    if (!inTransition) return true;
    setBlockedAt(timeSec);
    return false;
  };
  const gesture = useFrameEditGesture({
    rootRef, timeline, timeSec, platforms, selected, beginEdit,
    onSelect: edits.select,
    onCommit: edits.edit,
    onPreview: edits.preview,
  });
  const { drag, preview } = gesture;
  const onKeyDown = useFrameKeyboard(props, frame, () => {
    if (!drag.isDragging()) return false;
    drag.cancel();
    return true;
  });

  const pointer = useOverlayPointer(rootRef, props, frame, drag);
  const { hovered } = pointer;
  const typing = selected?.layer.kind === 'text' && edits.state.typingKey === keyOfLayerOnScreen(selected) ? selected : null;
  const announcement = frameAnnouncement(selected, timeline, layerName, t);

  return (
    <div
      ref={rootRef}
      role="group"
      tabIndex={0}
      aria-label={t('media.frameEdit.region')}
      aria-describedby={hintId}
      className="absolute inset-0 touch-none outline-none focus-visible:ring-2 focus-visible:ring-ring"
      {...drag.handlers}
      onPointerDown={(event) => drag.begin(event, { kind: 'move' })}
      onPointerMove={pointer.onPointerMove}
      onPointerLeave={pointer.onPointerLeave}
      onDoubleClick={pointer.onDoubleClick}
      onKeyDown={onKeyDown}
    >
      <p id={hintId} className="sr-only">{t('media.frameEdit.instructions')}</p>
      {hovered && hovered !== selected ? <FrameBoxOutline box={hovered.box} rotation={hovered.rotation} variant="hover" /> : null}
      {selected && !typing ? (
        <SelectionFrame
          box={preview?.screenBox ?? selected.box}
          rotation={preview?.rotation ?? selected.rotation}
          onHandlePointerDown={(event, handle) => drag.begin(event, { kind: 'resize', handle })}
          onTurnPointerDown={(event) => drag.begin(event, { kind: 'rotate' })}
          turnReadout={preview?.turnDeg === undefined ? null : t('media.frameEdit.angle', { deg: Math.round(preview.turnDeg * 10) / 10 })}
          handlers={drag.handlers}
        />
      ) : null}
      {preview?.guides.map((guide) => <SnapGuideLine key={`${guide.axis}-${guide.at}`} guide={guide} />)}
      {typing && typing.layer.kind === 'text' ? (
        <InlineTextEditor
          layer={typing.layer}
          box={typing.box}
          rotation={typing.rotation}
          timeline={timeline}
          frameHeightPx={frameHeightPx}
          layerName={layerName(typing)}
          onFinish={(text) => {
            if (typing.layer.kind === 'text' && text !== typing.layer.text) edits.edit(keyOfLayerOnScreen(typing), { text });
            edits.endTyping();
            rootRef.current?.focus();
          }}
        />
      ) : null}
      {blockedAt === timeSec && inTransition ? (
        <p className="absolute inset-x-0 top-2 m-0 mx-auto w-fit rounded bg-background px-2 py-1 text-xs text-foreground">
          {t('media.frameEdit.inTransition')}
        </p>
      ) : null}
      <p aria-live="polite" className="sr-only">{announcement}</p>
    </div>
  );
}
