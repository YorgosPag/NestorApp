/**
 * ADR-957 §3.21 — the ONE layout of a lane row: a label column, then the time column every box, boundary and the
 * playhead share. The label width (`7rem`) and the gap (`gap-2` = `0.5rem`) live HERE only — the lane's grid and the
 * playhead's track are built from the same two values, so the playhead can never drift off the boxes.
 *
 * Tailwind reads class names as literals (it scans `.ts`), hence complete strings, not templates.
 *
 * @module components/video-composer/lanes/timeline-lane-layout
 */

/** A lane row: label column `7rem`, time column the rest, gap `0.5rem`. */
export const LANE_ROW_CLASS = 'grid grid-cols-[7rem_1fr] items-center gap-2';

/** The time column across the whole stack — label column + gap from the left (same values as `LANE_ROW_CLASS`). */
export const LANE_TIME_TRACK_CLASS = 'pointer-events-none absolute inset-y-0 left-[calc(7rem+0.5rem)] right-0';

/** Height of the time column of a lane. `tall` = room for a waveform (audio). */
export type LaneSize = 'default' | 'tall';

export const LANE_HEIGHT_CLASS = {
  default: 'h-9',
  tall: 'h-14',
} as const satisfies Record<LaneSize, string>;
