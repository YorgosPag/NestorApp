'use client';

/**
 * ADR-957 §3.21 — ONE lane of the editor's timeline: boxes in time (`<button>`s, positioned ONLY by `laneSpan`), the
 * controls between neighbouring boxes (`renderBoundary`, e.g. scene transitions), keyboard + pointer editing and a live
 * region. The shell knows nothing of scenes or audio: the scene lane and the audio lane are consumers.
 *
 * 🔑 No overlap API: a box is where its times say, gaps are real gaps. Limits beyond `[0, duration]` and one frame are the
 *   consumer's — it receives a proposal (`onItemChange`) and decides.
 * 🔑 Accessible: a list of buttons with their times; ← → ±1 frame, Shift ±1 s, `[` `]` pick an edge, Esc the whole box;
 *   every keyboard edit is spoken. (The filmstrip stays `aria-hidden` — this lane is the accessible one.)
 *
 * @module components/video-composer/lanes/TimelineLane
 */

import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';

import { useSizeObserver } from '@/hooks/media/useElementSize';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { formatNumberIn } from '@/lib/intl-formatting';
import { cn } from '@/lib/utils';

import {
  laneBoundaries,
  laneSpan,
  type LaneEdge,
  type LaneItemChange,
  type LaneSpan,
  type TimelineLaneItem,
} from './timeline-lane-geometry';
import { useLaneItemEdit, type LaneEditAnnouncement, type LaneItemHandlers } from './use-lane-item-edit';

export interface TimelineLaneProps<T extends TimelineLaneItem = TimelineLaneItem> {
  readonly id: string;
  readonly label: string;
  readonly durationSec: number;
  /** Frame rate of the video — one keyboard step and the grid every edit lands on. */
  readonly fps: number;
  readonly items: readonly T[];
  readonly selectedId?: string | null;
  readonly onSelect?: (item: T) => void;
  /** A proposed change; absent ⇒ the lane is read-only (select only). */
  readonly onItemChange?: (item: T, change: LaneItemChange) => void;
  readonly snapTargetsSec?: readonly number[];
  /** The box's content (default: its label). `span` in fractions of the lane, `laneWidthPx` for layout decisions. */
  readonly renderItem?: (item: T, span: LaneSpan, laneWidthPx: number) => ReactNode;
  /** A control on the boundary between two neighbouring boxes (outside the boxes — never a button inside a button). */
  readonly renderBoundary?: (pair: { readonly before: T; readonly after: T }) => ReactNode;
}

/** Places an element at a span of its lane — imperatively, a continuous position is not a class (as the filmstrip). */
function usePlacement(ref: RefObject<HTMLElement | null>, span: LaneSpan, withWidth: boolean): void {
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.style.left = `${span.start * 100}%`;
    if (withWidth) element.style.width = `${span.width * 100}%`;
  }, [ref, span.start, span.width, withWidth]);
}

function useLaneWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  const onSize = useCallback((w: number) => setWidth((prev) => (prev === w ? prev : w)), []);
  useSizeObserver(ref, onSize);
  return width;
}

/** Static keys (CHECK 3.8 / 3.13 resolve literals, not templates). */
const EDGE_ANNOUNCEMENT_KEY = {
  move: 'media.lanes.announce.edge.move',
  start: 'media.lanes.announce.edge.start',
  end: 'media.lanes.announce.edge.end',
} as const satisfies Record<LaneEdge, string>;

function seconds(value: number, locale: string): string {
  return formatNumberIn(locale, value, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** The live region's sentence for a keyboard edit. */
function useAnnouncer() {
  const { t, i18n } = useTranslation('files-media');
  const [message, setMessage] = useState('');
  const announce = useCallback((item: TimelineLaneItem, event: LaneEditAnnouncement) => {
    if (event.kind === 'edge') {
      setMessage(t(EDGE_ANNOUNCEMENT_KEY[event.edge], { label: item.label }));
      return;
    }
    const { startSec, endSec } = event.change;
    setMessage(t('media.lanes.announce.change', {
      label: item.label, start: seconds(startSec, i18n.language), end: seconds(endSec, i18n.language),
    }));
  }, [t, i18n.language]);
  return { message, announce };
}

interface LaneBoxProps<T extends TimelineLaneItem> {
  readonly item: T;
  readonly span: LaneSpan;
  readonly selected: boolean;
  readonly editable: boolean;
  readonly edge: LaneEdge;
  readonly describedBy: string;
  readonly handlers: LaneItemHandlers;
  readonly onSelect?: (item: T) => void;
  readonly children: ReactNode;
}

function LaneBox<T extends TimelineLaneItem>({ item, span, selected, editable, edge, describedBy, handlers, onSelect, children }: LaneBoxProps<T>) {
  const { t, i18n } = useTranslation('files-media');
  const ref = useRef<HTMLLIElement>(null);
  usePlacement(ref, span, true);
  const name = t('media.lanes.item', {
    label: item.label, start: seconds(item.startSec, i18n.language), end: seconds(item.endSec, i18n.language),
  });
  return (
    <li ref={ref} className="absolute inset-y-0">
      <button
        type="button"
        aria-label={name}
        aria-pressed={onSelect ? selected : undefined}
        aria-describedby={editable ? describedBy : undefined}
        data-edge={edge}
        onClick={onSelect ? () => onSelect(item) : undefined}
        className={cn(
          'relative flex h-full w-full touch-none select-none items-center overflow-hidden rounded-sm border bg-muted px-1 text-left text-xs',
          selected ? 'border-primary ring-2 ring-ring' : 'border-border',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        )}
        {...handlers}
      >
        {editable && <span data-lane-edge="start" aria-hidden className={cn('absolute inset-y-0 left-0 w-1.5 cursor-ew-resize', edge === 'start' && 'bg-primary')} />}
        <span className="truncate">{children}</span>
        {editable && <span data-lane-edge="end" aria-hidden className={cn('absolute inset-y-0 right-0 w-1.5 cursor-ew-resize', edge === 'end' && 'bg-primary')} />}
      </button>
    </li>
  );
}

function LaneBoundary({ at, children }: { readonly at: number; readonly children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const span = useMemo(() => ({ start: at, width: 0 }), [at]);
  usePlacement(ref, span, false);
  return <span ref={ref} className="absolute top-1/2 z-10 -translate-x-1/2 -translate-y-1/2">{children}</span>;
}

export function TimelineLane<T extends TimelineLaneItem>(props: TimelineLaneProps<T>) {
  const { id, label, durationSec, fps, items, selectedId, onSelect, onItemChange, snapTargetsSec, renderItem, renderBoundary } = props;
  const { t } = useTranslation('files-media');
  const laneRef = useRef<HTMLDivElement>(null);
  const laneWidthPx = useLaneWidth(laneRef);
  const { message, announce } = useAnnouncer();
  const { handlersFor, edgeOf } = useLaneItemEdit<T>({ laneRef, durationSec, fps, snapTargetsSec, onItemChange, onAnnounce: announce });
  const labelId = `${id}-label`;
  const helpId = `${id}-help`;

  return (
    <div role="group" aria-labelledby={labelId} className="grid grid-cols-[7rem_1fr] items-center gap-2">
      <span id={labelId} className="truncate text-xs font-medium text-muted-foreground">{label}</span>
      <div ref={laneRef} className="relative h-9">
        <ul className="relative h-full">
          {items.map((item) => {
            const span = laneSpan(item, durationSec);
            return (
              <LaneBox
                key={item.id}
                item={item}
                span={span}
                selected={item.id === selectedId}
                editable={Boolean(onItemChange)}
                edge={edgeOf(item.id)}
                describedBy={helpId}
                handlers={handlersFor(item)}
                onSelect={onSelect}
              >
                {renderItem ? renderItem(item, span, laneWidthPx) : item.label}
              </LaneBox>
            );
          })}
        </ul>
        {renderBoundary && laneBoundaries(items).map((pair) => (
          <LaneBoundary key={`${pair.before.id}|${pair.after.id}`} at={laneSpan(pair.after, durationSec).start}>
            {renderBoundary(pair)}
          </LaneBoundary>
        ))}
      </div>
      <p id={helpId} hidden>{t('media.lanes.instructions')}</p>
      <p role="status" aria-live="polite" className="sr-only">{message}</p>
    </div>
  );
}
