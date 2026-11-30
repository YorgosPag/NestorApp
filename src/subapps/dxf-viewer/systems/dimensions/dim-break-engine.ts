/**
 * ADR-362 Phase K1 — DIMBREAK engine.
 *
 * Pure computation: given a `DimGeometry` and a set of scene entities that
 * cross the dimension's line segments, produces a `DimBreakResult` containing
 * the original segments split at every crossing with a gap of `DimStyle.breakGap`.
 *
 * Supported crossing entity types: LINE, LWPOLYLINE, POLYLINE (segments).
 * Circles and arcs are not yet supported (deferred — rare case for dimensions).
 * Angular arc-break is deferred to Phase K1+.
 *
 * Auto mode: computed entirely from geometry + scene entities at render time.
 * Manual mode: caller supplies explicit `manualBreakPoints` (world-space points
 *   along the respective segment); the engine converts them to `t` parameters
 *   and applies gaps — no scene-entity scan needed.
 *
 * @see docs/centralized-systems/reference/adrs/ADR-362-enterprise-dimension-system.md §D12
 */

import type { DimGeometry, DimLineSegment } from './dim-geometry-builder';
import type { DimStyle, DimensionManualBreaks } from '../../types/dimension';
import type { Point2D } from '../../rendering/types/Types';
import type { Entity } from '../../types/entities';
import {
  isLineEntity,
  isLWPolylineEntity,
  isPolylineEntity,
} from '../../types/entities';
import { GeometricCalculations } from '../../snapping/shared/GeometricCalculations';
import { getPolylineSegments } from '../../rendering/entities/shared/geometry-rendering-utils';
import {
  deduplicateTs,
  pathToSegments,
  pointAtT,
  splitAtTs,
  type DimBreakResult,
} from './dim-manual-breaks';

// ── Public types ─────────────────────────────────────────────────────────────

// ADR-922 §3.14 — the manual half (types + `computeManualBreaks` + the segment arithmetic) is the
// portable leaf `dim-manual-breaks.ts`; re-exported so every importer of this engine is unchanged.
export {
  computeManualBreaks,
  type DimBreakResult,
  type ManualBreakInput,
} from './dim-manual-breaks';

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Auto mode: scan crossing entities for intersections and apply gaps.
 *
 * @param geometry       - Geometry from `buildDimensionGeometry`.
 * @param crossingEntities - All scene entities except the dimension itself.
 * @param style          - Resolved DimStyle (`breakGap` field drives gap size).
 * @returns `DimBreakResult` with split segments, or the original segments unchanged
 *          when no intersections are found.
 */
export function computeAutoBreaks(
  geometry: DimGeometry,
  crossingEntities: readonly Entity[],
  style: DimStyle,
): DimBreakResult {
  const halfGap = style.breakGap / 2;
  if (halfGap <= 0) return {};

  const crossingSegments = extractEntitySegments(crossingEntities);

  if (geometry.kind === 'linear') {
    return {
      dimLineSegments: splitSegmentByEntities(
        geometry.dimLine, crossingSegments, halfGap,
      ),
      extLine1Segments: geometry.extLine1
        ? splitSegmentByEntities(geometry.extLine1, crossingSegments, halfGap)
        : undefined,
      extLine2Segments: geometry.extLine2
        ? splitSegmentByEntities(geometry.extLine2, crossingSegments, halfGap)
        : undefined,
    };
  }

  if (geometry.kind === 'angular') {
    return {
      extLine1Segments: geometry.extLine1
        ? splitSegmentByEntities(geometry.extLine1, crossingSegments, halfGap)
        : undefined,
      extLine2Segments: geometry.extLine2
        ? splitSegmentByEntities(geometry.extLine2, crossingSegments, halfGap)
        : undefined,
    };
  }

  if (geometry.kind === 'radial') {
    const leaderSegs = pathToSegments(geometry.leaderPath);
    const broken = leaderSegs.flatMap((s) =>
      splitSegmentByEntities(s, crossingSegments, halfGap),
    );
    return { leaderSegments: broken };
  }

  return {};
}

/**
 * Compute the world-space break points where `crossingEntities` intersect the
 * dimension's rendered segments — the persistable input for `computeManualBreaks`
 * (and the `DimensionEntity.manualBreaks` field). Pure geometry, gap-independent:
 * the DIMSTYLE `breakGap` is applied later at render. Returns an empty object
 * when nothing crosses. Reuses the same `findIntersectionTs` SSoT as auto mode.
 *
 * @param geometry         - Geometry from `buildDimensionGeometry`.
 * @param crossingEntities - Scene entities except the dimension itself.
 */
export function computeAutoBreakPoints(
  geometry: DimGeometry,
  crossingEntities: readonly Entity[],
): DimensionManualBreaks {
  const crossingSegments = extractEntitySegments(crossingEntities);
  if (crossingSegments.length === 0) return {};

  const crossPoints = (seg: DimLineSegment): readonly Point2D[] | undefined => {
    const pts = findIntersectionTs(seg, crossingSegments).map((t) => pointAtT(seg, t));
    return pts.length > 0 ? pts : undefined;
  };

  if (geometry.kind === 'linear') {
    return {
      dimLinePoints: crossPoints(geometry.dimLine),
      extLine1Points: geometry.extLine1 ? crossPoints(geometry.extLine1) : undefined,
      extLine2Points: geometry.extLine2 ? crossPoints(geometry.extLine2) : undefined,
    };
  }

  if (geometry.kind === 'angular') {
    return {
      extLine1Points: geometry.extLine1 ? crossPoints(geometry.extLine1) : undefined,
      extLine2Points: geometry.extLine2 ? crossPoints(geometry.extLine2) : undefined,
    };
  }

  if (geometry.kind === 'radial') {
    const pts = pathToSegments(geometry.leaderPath).flatMap(
      (s) => findIntersectionTs(s, crossingSegments).map((t) => pointAtT(s, t)),
    );
    return { leaderPoints: pts.length > 0 ? pts : undefined };
  }

  return {};
}

// ── Internal helpers ──────────────────────────────────────────────────────────

/** Extract all line segments from a mixed entity array. */
function extractEntitySegments(entities: readonly Entity[]): DimLineSegment[] {
  const out: DimLineSegment[] = [];
  for (const e of entities) {
    if (isLineEntity(e)) {
      out.push({ start: e.start, end: e.end });
      continue;
    }
    if (isLWPolylineEntity(e) && e.vertices.length >= 2) {
      const segs = getPolylineSegments(e.vertices, e.closed ?? false);
      for (const s of segs) out.push({ start: s.start, end: s.end });
      continue;
    }
    if (isPolylineEntity(e) && e.vertices.length >= 2) {
      const segs = getPolylineSegments(e.vertices, e.closed ?? false);
      for (const s of segs) out.push({ start: s.start, end: s.end });
    }
  }
  return out;
}

/** Find all intersection t-values of `target` segment against a set of crossing segments. */
function findIntersectionTs(
  target: DimLineSegment,
  crossings: readonly DimLineSegment[],
): number[] {
  const ts: number[] = [];
  const dx = target.end.x - target.start.x;
  const dy = target.end.y - target.start.y;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-12) return ts;

  for (const c of crossings) {
    const pt = GeometricCalculations.getLineIntersection(
      target.start, target.end, c.start, c.end,
    );
    if (!pt) continue;
    const t = ((pt.x - target.start.x) * dx + (pt.y - target.start.y) * dy) / len2;
    if (t > 0 && t < 1) ts.push(t);
  }

  ts.sort((a, b) => a - b);
  return deduplicateTs(ts);
}

function splitSegmentByEntities(
  seg: DimLineSegment,
  crossings: readonly DimLineSegment[],
  halfGap: number,
): DimLineSegment[] {
  const ts = findIntersectionTs(seg, crossings);
  return splitAtTs(seg, ts, halfGap);
}

