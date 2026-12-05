'use client';

/**
 * ADR-957 §3.21 — the stack of lanes under the preview (scenes, music, …): one labelled region, every lane on the same
 * time axis (each `TimelineLane` gets the same `durationSec` + `fps` from its consumer), labels in one column.
 *
 * 🔑 ONE playhead across the whole stack, on the time column of `timeline-lane-layout` (the same values the lanes' grid
 *   uses) and placed by `laneSpan` (the same mapping as every box) ⇒ it cannot drift off the boxes. Decorative
 *   (`aria-hidden`): the player announces the time.
 *
 * @module components/video-composer/lanes/TimelineLanes
 */

import { useRef, type ReactNode } from 'react';

import { useFractionalPlacement } from '@/hooks/layout/useFractionalPlacement';

import { laneSpan } from './timeline-lane-geometry';
import { LANE_TIME_TRACK_CLASS } from './timeline-lane-layout';

export interface TimelineLanesProps {
  /** Accessible name of the whole stack (e.g. «Χρονολόγιο»). */
  readonly label: string;
  /** `TimelineLane` elements, top to bottom. */
  readonly children: ReactNode;
  /** Where the player is, seconds — with `durationSec`, draws the playhead. Absent ⇒ no playhead. */
  readonly playheadSec?: number;
  /** Length of the time axis the lanes share, seconds. */
  readonly durationSec?: number;
}

function Playhead({ atSec, durationSec }: { readonly atSec: number; readonly durationSec: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useFractionalPlacement(ref, { start: laneSpan({ startSec: atSec, endSec: atSec }, durationSec).start });
  return <span ref={ref} data-lane-playhead className="absolute inset-y-0 w-px -translate-x-1/2 bg-foreground" />;
}

export function TimelineLanes({ label, children, playheadSec, durationSec }: TimelineLanesProps) {
  const showPlayhead = playheadSec !== undefined && durationSec !== undefined && durationSec > 0;
  return (
    <section aria-label={label} className="relative flex flex-col gap-1">
      {children}
      {showPlayhead && (
        <span aria-hidden className={LANE_TIME_TRACK_CLASS}>
          <Playhead atSec={playheadSec} durationSec={durationSec} />
        </span>
      )}
    </section>
  );
}
