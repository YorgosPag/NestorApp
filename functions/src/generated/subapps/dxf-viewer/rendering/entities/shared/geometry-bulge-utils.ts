// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/subapps/dxf-viewer/rendering/entities/shared/geometry-bulge-utils.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:e401a38c1f658d2cf8f4d082e6e5e6e5dbbd73f693250ece444da51f26243760

/**
 * GEOMETRY BULGE UTILITIES — re-export of the SSoT `@/lib/geometry/polyline-bulge` (ADR-510 Φ3a · ADR-920 Β6.11 Ζ1).
 *
 * The bulge↔arc math moved to `src/lib/geometry/` so the owner's plot-outline import (outside the subapp, CHECK 3.62)
 * reads arcs with the SAME formula the renderer, the DXF writer and the measurements use. This path stays so the
 * subapp's callers keep their import unchanged.
 */

export {
  BULGE_STRAIGHT_EPS,
  bulgeToArc,
  bulgeToPolyline,
  bulgeApexPoint,
  bulgeFromApexPoint,
  bulgeSegmentExtremes,
  expandPolyline,
  hasAnyBulge,
  isStraightSegment,
  type BulgeArc,
} from '../../../../../lib/geometry/polyline-bulge';
