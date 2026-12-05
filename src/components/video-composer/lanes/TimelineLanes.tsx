'use client';

/**
 * ADR-957 §3.21 — the stack of lanes under the preview (scenes, music, …): one labelled region, every lane on the same
 * time axis (each `TimelineLane` gets the same `durationSec` + `fps` from its consumer), labels in one column.
 *
 * @module components/video-composer/lanes/TimelineLanes
 */

import type { ReactNode } from 'react';

export interface TimelineLanesProps {
  /** Accessible name of the whole stack (e.g. «Χρονολόγιο»). */
  readonly label: string;
  /** `TimelineLane` elements, top to bottom. */
  readonly children: ReactNode;
}

export function TimelineLanes({ label, children }: TimelineLanesProps) {
  return (
    <section aria-label={label} className="flex flex-col gap-1">
      {children}
    </section>
  );
}
