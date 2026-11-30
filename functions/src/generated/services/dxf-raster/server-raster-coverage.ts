// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/services/dxf-raster/server-raster-coverage.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:31c87814d943108538adf47a39af1d020370fe627c2ff0e46e981d2d60230e2a

/**
 * ADR-922 §3.14 — which canvas entity types the SERVER raster paints (thumbnail · publish PNG), and
 * why every other one is left out. One row per `RenderableEntityType` — the compiler refuses a
 * missing or unknown type (`Record` over the union), and `__tests__/server-raster-coverage.test.ts`
 * binds the `painted` rows to the ink judge itself (`sceneEntityInkOf` must answer for them).
 *
 * Before this the answer was a `switch` with a silent `default: skipped += 1` — `lwpolyline`,
 * `dimension` and `topo-surface` (the contour plan of «2ος Όροφος») fell into it unseen.
 * A type that is excluded is still COUNTED per type in `skippedByType` at render time.
 *
 * Projected into Cloud Functions (ADR-874) — type-only imports.
 *
 * @module services/dxf-raster/server-raster-coverage
 */

import type { RenderableEntityType } from '../../subapps/dxf-viewer/rendering/contract/renderable-entity-type';

export type ServerRasterCoverage =
  | { readonly status: 'painted'; readonly kernel: string }
  | { readonly status: 'excluded'; readonly reason: string };

const LINE_KERNEL = 'sceneStrokeGeometryOf (rendering/entities/shared/scene-stroke-geometry)';
const NEXT_STEP = 'ADR-922 §5.9 — not yet a world-space plan shared with the canvas; counted in skippedByType';
const BIM_REASON = 'BIM element — a persisted DXF scene of an imported drawing carries none; its 2D plan is a BIM renderer, ADR-922 §5.9';

export const SERVER_RASTER_COVERAGE: Readonly<Record<RenderableEntityType, ServerRasterCoverage>> = {
  line: { status: 'painted', kernel: LINE_KERNEL },
  polyline: { status: 'painted', kernel: LINE_KERNEL },
  lwpolyline: { status: 'painted', kernel: LINE_KERNEL },
  circle: { status: 'painted', kernel: LINE_KERNEL },
  arc: { status: 'painted', kernel: LINE_KERNEL },
  ellipse: { status: 'painted', kernel: LINE_KERNEL },
  spline: { status: 'painted', kernel: LINE_KERNEL },
  rectangle: { status: 'painted', kernel: LINE_KERNEL },
  rect: { status: 'painted', kernel: LINE_KERNEL },
  'topo-surface': { status: 'painted', kernel: LINE_KERNEL },
  text: { status: 'painted', kernel: 'sceneTextInkOf (text-engine/outline/scene-text-ink)' },
  mtext: { status: 'painted', kernel: 'sceneTextInkOf (text-engine/outline/scene-text-ink)' },
  dimension: { status: 'painted', kernel: 'dimensionPlotOf + dimTextPlotOf (systems/dimensions)' },
  xline: { status: 'excluded', reason: 'infinite construction line — AutoCAD leaves XLINE/RAY out of Zoom Extents and plots them clipped to the view; a thumbnail has no view to clip to' },
  ray: { status: 'excluded', reason: 'infinite construction ray — see xline' },
  point: { status: 'excluded', reason: `PDMODE glyph sized in screen pixels (PointRenderer) — ${NEXT_STEP}` },
  'angle-measurement': { status: 'excluded', reason: `interactive measurement overlay — ${NEXT_STEP}` },
  hatch: { status: 'excluded', reason: `pattern / gradient / image fills (HatchRenderer) — ${NEXT_STEP}` },
  leader: { status: 'excluded', reason: `leader callout (LeaderRenderer) — ${NEXT_STEP}` },
  'annotation-symbol': { status: 'excluded', reason: `north arrow / symbol (AnnotationSymbolRenderer) — ${NEXT_STEP}` },
  'scale-bar': { status: 'excluded', reason: `graphic scale bar (ScaleBarRenderer) — ${NEXT_STEP}` },
  'opening-info-tag': { status: 'excluded', reason: `opening tag (OpeningInfoTagRenderer) — ${NEXT_STEP}` },
  table: { status: 'excluded', reason: `N×M table (TableRenderer) — ${NEXT_STEP}` },
  image: { status: 'excluded', reason: `raster image — needs its bytes fetched from Storage; ${NEXT_STEP}` },
  wall: { status: 'excluded', reason: BIM_REASON },
  opening: { status: 'excluded', reason: BIM_REASON },
  slab: { status: 'excluded', reason: BIM_REASON },
  'slab-opening': { status: 'excluded', reason: BIM_REASON },
  column: { status: 'excluded', reason: BIM_REASON },
  beam: { status: 'excluded', reason: BIM_REASON },
  foundation: { status: 'excluded', reason: BIM_REASON },
  stair: { status: 'excluded', reason: BIM_REASON },
  railing: { status: 'excluded', reason: BIM_REASON },
  roof: { status: 'excluded', reason: BIM_REASON },
  'floor-finish': { status: 'excluded', reason: BIM_REASON },
  'wall-covering': { status: 'excluded', reason: BIM_REASON },
  'thermal-space': { status: 'excluded', reason: BIM_REASON },
  'space-separator': { status: 'excluded', reason: BIM_REASON },
  furniture: { status: 'excluded', reason: BIM_REASON },
  'floorplan-symbol': { status: 'excluded', reason: BIM_REASON },
  'mep-fixture': { status: 'excluded', reason: BIM_REASON },
  'electrical-panel': { status: 'excluded', reason: BIM_REASON },
  'mep-manifold': { status: 'excluded', reason: BIM_REASON },
  'mep-radiator': { status: 'excluded', reason: BIM_REASON },
  'mep-boiler': { status: 'excluded', reason: BIM_REASON },
  'mep-water-heater': { status: 'excluded', reason: BIM_REASON },
  'mep-segment': { status: 'excluded', reason: BIM_REASON },
  'mep-fitting': { status: 'excluded', reason: BIM_REASON },
  'mep-underfloor': { status: 'excluded', reason: BIM_REASON },
  'imported-mesh': { status: 'excluded', reason: BIM_REASON },
  'generic-solid': { status: 'excluded', reason: BIM_REASON },
};

/** Does the server raster paint this scene type? Unknown types (not canvas-renderable) — no. */
export function isServerPaintedType(type: string): boolean {
  return Object.prototype.hasOwnProperty.call(SERVER_RASTER_COVERAGE, type)
    && SERVER_RASTER_COVERAGE[type as RenderableEntityType].status === 'painted';
}
