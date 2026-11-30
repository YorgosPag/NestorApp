// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/subapps/dxf-viewer/systems/dimensions/dim-manual-breaks.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:7e7549f1c5170ae3d8223db9e184efccdc29833263c6ba19881460bbafcd7033

/**
 * ADR-362 Phase K · ADR-922 §3.14 — DIMBREAK, the MANUAL half (persisted break points → gapped segments).
 *
 * `DimensionEntity.manualBreaks` is what a scene STORES (the DIMBREAK command computes it once from
 * the crossing entities). Applying it is pure segment arithmetic, so it lives in this portable leaf —
 * the canvas renderer and the server raster cut the SAME gaps. The AUTOMATIC half (scanning crossing
 * entities, `computeAutoBreaks` / `computeAutoBreakPoints`) stays in `dim-break-engine.ts`, which
 * re-exports everything here so its importers are unchanged.
 *
 * Portable (projected into Cloud Functions, ADR-874): type-only imports.
 *
 * @module systems/dimensions/dim-manual-breaks
 */

import type { DimGeometry, DimLineSegment } from './dim-geometry-builder';
import type { DimStyle, DimensionManualBreaks } from '../../types/dimension';
import type { Point2D } from '../../rendering/types/point2d';

// ── Public types ─────────────────────────────────────────────────────────────

/** Segments produced after applying break gaps (one original → N split pieces). */
export interface DimBreakResult {
  /** dim line segments (linear/aligned/chained only; undefined for radial/angular). */
  readonly dimLineSegments?: readonly DimLineSegment[];
  /** First extension line segments (linear + angular). */
  readonly extLine1Segments?: readonly DimLineSegment[];
  /** Second extension line segments (linear + angular). */
  readonly extLine2Segments?: readonly DimLineSegment[];
  /** Radial leader path segments (radial kind only). */
  readonly leaderSegments?: readonly DimLineSegment[];
}

/**
 * Input for manual break mode — explicit world-space break points on a segment.
 * SSoT shape lives in `types/dimension.ts` (it is also the persisted entity
 * field `DimensionEntity.manualBreaks`); aliased here for the engine call sites.
 */
export type ManualBreakInput = DimensionManualBreaks;

// ── Public API ────────────────────────────────────────────────────────────────

/** The two extension lines (linear + angular carry them) with their persisted break points. */
function extLineBreaks(
  geometry: { readonly extLine1?: DimLineSegment | null; readonly extLine2?: DimLineSegment | null },
  manual: ManualBreakInput,
  halfGap: number,
): Pick<DimBreakResult, 'extLine1Segments' | 'extLine2Segments'> {
  return {
    extLine1Segments: (geometry.extLine1 && manual.extLine1Points?.length)
      ? splitSegmentAtPoints(geometry.extLine1, manual.extLine1Points, halfGap)
      : undefined,
    extLine2Segments: (geometry.extLine2 && manual.extLine2Points?.length)
      ? splitSegmentAtPoints(geometry.extLine2, manual.extLine2Points, halfGap)
      : undefined,
  };
}

/**
 * Manual mode: apply gaps at caller-supplied world-space break points.
 *
 * @param geometry  - Geometry from `buildDimensionGeometry`.
 * @param manual    - Explicit break points per segment type.
 * @param style     - Resolved DimStyle (`breakGap` drives gap size).
 */
export function computeManualBreaks(
  geometry: DimGeometry,
  manual: ManualBreakInput,
  style: DimStyle,
): DimBreakResult {
  const halfGap = style.breakGap / 2;
  if (halfGap <= 0) return {};

  const result: DimBreakResult = {};

  if (geometry.kind === 'linear') {
    const dimResult: DimBreakResult = {
      dimLineSegments: manual.dimLinePoints?.length
        ? splitSegmentAtPoints(geometry.dimLine, manual.dimLinePoints, halfGap)
        : undefined,
      ...extLineBreaks(geometry, manual, halfGap),
    };
    return dimResult;
  }

  if (geometry.kind === 'angular') {
    return extLineBreaks(geometry, manual, halfGap);
  }

  if (geometry.kind === 'radial' && manual.leaderPoints?.length) {
    const points = manual.leaderPoints;
    const broken = pathToSegments(geometry.leaderPath).flatMap((s) =>
      splitSegmentAtPoints(s, points, halfGap),
    );
    return { leaderSegments: broken };
  }

  return result;
}

// ── Segment arithmetic (shared with the automatic half) ───────────────────────

/** World point at parameter `t` (0..1) along a segment. */
export function pointAtT(seg: DimLineSegment, t: number): Point2D {
  return {
    x: seg.start.x + t * (seg.end.x - seg.start.x),
    y: seg.start.y + t * (seg.end.y - seg.start.y),
  };
}

/** Remove t values that are within ε of each other (same crossing). */
export function deduplicateTs(sorted: number[]): number[] {
  const result: number[] = [];
  for (let i = 0; i < sorted.length; i++) {
    if (i === 0 || sorted[i] - sorted[i - 1] > 1e-6) result.push(sorted[i]);
  }
  return result;
}

/**
 * Split a segment into sub-segments by applying a gap around each `t` value.
 * Uses interval arithmetic: compute gap spans [max(0,t-halfT), min(1,t+halfT)],
 * merge overlapping gaps, then emit the complement as drawable segments.
 * `halfGap` is in world units; segment length scales t.
 */
export function splitAtTs(
  seg: DimLineSegment,
  ts: readonly number[],
  halfGap: number,
): DimLineSegment[] {
  if (ts.length === 0) return [seg];

  const dx = seg.end.x - seg.start.x;
  const dy = seg.end.y - seg.start.y;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len < 1e-9) return [seg];

  const halfT = halfGap / len;

  // Build gap intervals clamped to [0,1].
  const gaps: Array<[number, number]> = ts.map((t) => [
    Math.max(0, t - halfT),
    Math.min(1, t + halfT),
  ]);

  // Sort + merge overlapping gaps.
  gaps.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const gap of gaps) {
    if (merged.length > 0 && gap[0] <= merged[merged.length - 1][1] + 1e-9) {
      merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], gap[1]);
    } else {
      merged.push([gap[0], gap[1]]);
    }
  }

  // Emit segments in the complement of the merged gaps.
  const result: DimLineSegment[] = [];
  let cursor = 0;
  for (const [gapStart, gapEnd] of merged) {
    if (gapStart - cursor > 1e-6) {
      result.push(interpolateSegment(seg, cursor, gapStart));
    }
    cursor = gapEnd;
  }
  if (1 - cursor > 1e-6) {
    result.push(interpolateSegment(seg, cursor, 1));
  }

  return result;
}

function interpolateSegment(seg: DimLineSegment, t0: number, t1: number): DimLineSegment {
  return { start: pointAtT(seg, t0), end: pointAtT(seg, t1) };
}

function splitSegmentAtPoints(
  seg: DimLineSegment,
  points: readonly Point2D[],
  halfGap: number,
): DimLineSegment[] {
  const dx = seg.end.x - seg.start.x;
  const dy = seg.end.y - seg.start.y;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-12) return [seg];

  const ts = points.map((p) =>
    ((p.x - seg.start.x) * dx + (p.y - seg.start.y) * dy) / len2,
  ).filter((t) => t > 0 && t < 1).sort((a, b) => a - b);

  return splitAtTs(seg, deduplicateTs(ts), halfGap);
}

export function pathToSegments(path: readonly Point2D[]): DimLineSegment[] {
  const segs: DimLineSegment[] = [];
  for (let i = 0; i + 1 < path.length; i++) {
    segs.push({ start: path[i], end: path[i + 1] });
  }
  return segs;
}
