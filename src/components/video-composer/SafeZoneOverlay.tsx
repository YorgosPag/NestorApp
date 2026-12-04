'use client';

/**
 * ADR-957 §3.16 · ADR-956 §4.2 — what a platform's UI covers, drawn OVER the preview canvas (never into the frame:
 * the only painter of a frame is `renderTimelineFrame`, so the MP4 can never carry the guides — Adobe Express rule).
 *
 * - Geometry = `safeZoneCoveredBoxes` (bands + extra areas such as TikTok's button column) — no second copy.
 * - Layers under the UI at THIS frame (`safeZoneIntrusionsAt`) are outlined: the editor sees which element, not
 *   just where the band is. This is what no editor surveyed does (they draw the band and leave the looking).
 * - SVG in frame fractions (`viewBox 0 0 1 1`, stretched to the canvas box): the overlay scales with the canvas
 *   with no measured size and no inline style; strokes stay 2 px (`non-scaling-stroke`).
 * - Decorative (`aria-hidden`): the same information is given as text by the safe-zone panel.
 *
 * @module components/video-composer/SafeZoneOverlay
 */

import { useMemo } from 'react';

import { VIDEO_PLATFORM_SPECS, type VideoPlatformId } from '@/config/video-platform-specs';
import {
  frameTimeSec,
  safeZoneCoveredBoxes,
  safeZoneIntrusionsAt,
  type VideoTimeline,
} from '@/lib/media/video-composer';

/** Scrim over the covered areas: dark enough to read as «covered», light enough to see what is under it. */
const COVERED_FILL_OPACITY = 0.55;
const INTRUSION_FILL_OPACITY = 0.15;

export interface SafeZoneOverlayProps {
  readonly timeline: VideoTimeline;
  readonly platform: VideoPlatformId;
  readonly frame: number;
}

export function SafeZoneOverlay({ timeline, platform, frame }: SafeZoneOverlayProps) {
  const covered = useMemo(() => safeZoneCoveredBoxes(VIDEO_PLATFORM_SPECS[platform].safeZone), [platform]);
  const intrusions = safeZoneIntrusionsAt(timeline, frameTimeSec(timeline, frame), platform);

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1 1"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      {/* Group opacity: the bands overlap at the corners, and a group is composited ONCE — no darker corners. */}
      <g className="fill-overlay" opacity={COVERED_FILL_OPACITY}>
        {covered.map((box, index) => (
          <rect key={`covered-${index}`} x={box.x} y={box.y} width={box.w} height={box.h} />
        ))}
      </g>
      {intrusions.map(({ layerId, box }) => (
        <rect
          key={`intrusion-${layerId}`}
          x={box.x}
          y={box.y}
          width={box.w}
          height={box.h}
          className="fill-destructive stroke-destructive"
          fillOpacity={INTRUSION_FILL_OPACITY}
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  );
}
