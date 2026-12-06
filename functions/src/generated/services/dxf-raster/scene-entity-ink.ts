// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/services/dxf-raster/scene-entity-ink.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:ccd9ca7b1c208fcb9d85fad3573da820b836f5ea7ff4b70d45c03b30a99a1660

/**
 * =============================================================================
 * ADR-922 §3.14 — THE ONE «what ink does this persisted entity leave?» (server raster)
 * =============================================================================
 *
 * Two server consumers ask it, so they cannot disagree:
 *   - `svg-from-dxf-scene` PAINTS every piece;
 *   - `publish-ink-bounds` FRAMES the picture by the same pieces (an entity that leaves no ink
 *     never stretches the frame; one that does is never cut off).
 *
 * Each answer is the canvas's own world-space plan — there is no server-side geometry:
 *   - line types (`line · polyline · lwpolyline · circle · arc · ellipse · spline · rectangle ·
 *     topo-surface`) → `sceneStrokeGeometryOf` (the `PolylineRenderer` / `SplineRenderer` /
 *     `EllipseRenderer` / `TopoSurfaceRenderer` decisions);
 *   - `text` / `mtext` → `sceneEntityTextInk` (the §5.1 glyph kernel);
 *   - `dimension` → `resolveDimensionRenderIn` → `dimensionFitOf` → `dimensionPlotOf` +
 *     `dimTextPlotOf`, the label as glyph outlines at the canvas em size (`emTextInkOf`).
 * Everything else answers `null` — the caller COUNTS it per type (`server-raster-coverage`).
 *
 * The persisted scene keeps no view state, so the dimension environment is the canvas's own
 * defaults: scene units `mm` + `DEFAULT_DRAWING_SCALE` (`PERSISTED_SCENE_TEXT_SIZE_CONTEXT`),
 * the built-in DIMSTYLEs, `DEFAULT_DISPLAY_UNIT`, and the readability span of the scene extents.
 *
 * Projected into Cloud Functions (ADR-874 · CHECK 3.93) — relative imports of projected modules only.
 *
 * @module services/dxf-raster/scene-entity-ink
 */

import type { Point2D } from '../../subapps/dxf-viewer/rendering/types/point2d';
import type { DimensionEntity } from '../../subapps/dxf-viewer/types/dimension';
import type { WorldPathCommand } from '../../subapps/dxf-viewer/text-engine/outline/scene-text-ink';
import { PERSISTED_SCENE_TEXT_SIZE_CONTEXT } from '../../subapps/dxf-viewer/text-engine/outline/scene-text-ink';
import { emTextInkOf, emTextWidthOf } from '../../subapps/dxf-viewer/text-engine/outline/em-text-ink';
import {
  sceneStrokeGeometryOf, type StrokePrimitive,
} from '../../subapps/dxf-viewer/rendering/entities/shared/scene-stroke-geometry';
import { resolveDimensionRenderIn, type ResolvedDimensionRender } from '../../subapps/dxf-viewer/systems/dimensions/dim-render-resolve';
import { BUILTIN_DIM_STYLE_SOURCE } from '../../subapps/dxf-viewer/systems/dimensions/dim-style-builtin-source';
import {
  arrowStampWorldPrimitives, dimensionFitOf, dimensionPlotOf, type DimPlotArc,
} from '../../subapps/dxf-viewer/systems/dimensions/dimension-plot';
import {
  dimInspectionPillOf, dimPrimaryTextHeight, dimPrimaryTextOf, dimTextMaskHalfSize, dimTextPlotOf, type DimTextPlot,
} from '../../subapps/dxf-viewer/systems/dimensions/dim-text-plot';
import { DEFAULT_DISPLAY_UNIT, type DisplayUnit } from '../../subapps/dxf-viewer/config/units';
import type { SceneUnits } from '../../subapps/dxf-viewer/utils/scene-units';
import { computeSceneBounds } from '../../lib/dxf-scene/scene-bounds';
import { radToDeg, RADIANS_TO_DEGREES } from '../../lib/geometry/angle';
import { forEachInkPoint, sceneEntityTextInk } from './svg-text-ink';
import { isServerPaintedType } from './server-raster-coverage';
import type { PlotColorRole } from '../../subapps/dxf-viewer/config/print-color-policy';

/**
 * ADR-922 §3.15 B0 — the DEVICE-INDEPENDENT pen of one piece (the BIM plan plots carry it: a wall's cut
 * edge is a heavy pen, its poché a thin one, its body a tint). Absent ⇒ the entity's layer ink at the
 * raster's hairline — the §3.14 behaviour of every DXF primitive, unchanged. The SVG device turns it into
 * ink (`applyPlotColor` on paper) and px (paper mm at the drawing scale), exactly as the print pass does.
 */
export interface InkPen {
  /** Paper line weight, ISO mm (strokes only). */
  readonly widthMm?: number;
  /** RAW colour, pre plot policy; `null` = the neutral ink (black on paper). Absent ⇒ the layer ink. */
  readonly color?: string | null;
  /** How the paper policy treats the colour — ink (default) · solid fill · translucent body tint. */
  readonly role?: PlotColorRole;
}

/** One piece of ink in world coordinates (y up). */
export type InkPiece =
  | { readonly kind: 'stroke'; readonly prim: StrokePrimitive; readonly pen?: InkPen }
  /** Glyph outlines (non-zero fill). */
  | { readonly kind: 'glyphs'; readonly commands: readonly WorldPathCommand[] }
  | { readonly kind: 'fill-polygon'; readonly points: readonly Point2D[]; readonly pen?: InkPen }
  | { readonly kind: 'fill-circle'; readonly center: Point2D; readonly radius: number }
  /** DIMTFILL — the label mask, painted in the PAPER colour (it hides what lies under the text). */
  | { readonly kind: 'mask'; readonly points: readonly Point2D[] };

export interface SceneEntityInk {
  readonly pieces: readonly InkPiece[];
  /** Characters drawn as `.notdef` (the «Missing SHX» of AutoCAD) — counted, never lost. */
  readonly missingGlyphs: number;
}

/** What the per-entity answer needs from the whole scene. */
export interface SceneInkEnvironment {
  readonly sceneUnits: SceneUnits;
  readonly drawingScale: number;
  readonly displayUnit: DisplayUnit;
  /** Longest side of the scene extents — the DIMSCALE readability clamp (as the canvas). */
  readonly sceneSpan: number;
  readonly dimensionsById: ReadonlyMap<string, DimensionEntity>;
  /** Douglas–Peucker tolerance for smoothed contours (`lodToleranceForScale` of the raster scale). */
  readonly smoothSimplifyTolerance: number;
}

export interface SceneEntityLike {
  readonly type: string;
  readonly id?: unknown;
  readonly [key: string]: unknown;
}

/** The environment of one persisted scene — the canvas's defaults (see the module doc). */
export function sceneInkEnvironmentOf(
  entities: ReadonlyArray<SceneEntityLike>,
  smoothSimplifyTolerance = 0,
): SceneInkEnvironment {
  const dimensionsById = new Map<string, DimensionEntity>();
  for (const e of entities) {
    if (e.type === 'dimension' && typeof e.id === 'string') dimensionsById.set(e.id, e as unknown as DimensionEntity);
  }
  const b = computeSceneBounds(entities as Parameters<typeof computeSceneBounds>[0]);
  const span = Math.max(b.max.x - b.min.x, b.max.y - b.min.y);
  return {
    sceneUnits: PERSISTED_SCENE_TEXT_SIZE_CONTEXT.sceneUnits,
    drawingScale: PERSISTED_SCENE_TEXT_SIZE_CONTEXT.drawingScale,
    displayUnit: DEFAULT_DISPLAY_UNIT,
    sceneSpan: Number.isFinite(span) && span > 0 ? span : 0,
    dimensionsById,
    smoothSimplifyTolerance,
  };
}

// ── Dimension ─────────────────────────────────────────────────────────────────────────────────


/** The angular arc of the plan as a visible-CCW stroke arc. */
function arcStroke(arc: DimPlotArc): StrokePrimitive {
  const ccw = arc.endRad - arc.startRad >= 0;
  const a = radToDeg(ccw ? arc.startRad : arc.endRad);
  const b = radToDeg(ccw ? arc.endRad : arc.startRad);
  return { kind: 'arc', center: arc.center, radius: arc.radius, startDeg: a, endDeg: b };
}

const segment = (a: Point2D, b: Point2D): InkPiece => ({ kind: 'stroke', prim: { kind: 'path', points: [a, b], closed: false } });

/** LOCAL text frame (x along the text, y DOWN, origin = anchor) → world. */
function textLocalToWorld(t: DimTextPlot, x: number, y: number): Point2D {
  const cos = Math.cos(t.rotation);
  const sin = Math.sin(t.rotation);
  const yy = y + t.tadOffset;
  return { x: t.anchor.x + x * cos + yy * sin, y: t.anchor.y + x * sin - yy * cos };
}

function rectLocal(t: DimTextPlot, halfW: number, halfH: number): Point2D[] {
  return [[-halfW, -halfH], [halfW, -halfH], [halfW, halfH], [-halfW, halfH]].map(([x, y]) => textLocalToWorld(t, x, y));
}

/** The ASME pill outline in the local frame (two half-circles + straight sides), as a closed world path. */
function inspectionPillPath(t: DimTextPlot, halfW: number, halfH: number): Point2D[] {
  const steps = 16;
  const pts: Point2D[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI / 2 + (Math.PI * i) / steps; // left cap: from bottom (π/2) through left to top (3π/2)
    pts.push(textLocalToWorld(t, -halfW + halfH * Math.cos(a), halfH * Math.sin(a)));
  }
  for (let i = 0; i <= steps; i++) {
    const a = -Math.PI / 2 + (Math.PI * i) / steps; // right cap: from top through right to bottom
    pts.push(textLocalToWorld(t, halfW + halfH * Math.cos(a), halfH * Math.sin(a)));
  }
  return pts;
}

function dimensionTextPieces(r: ResolvedDimensionRender, t: DimTextPlot, out: InkPiece[]): number {
  const family = r.style.textFontFamily || 'arial';
  const rotationDeg = radToDeg(t.rotation);
  let missing = 0;
  if (t.maskText && r.style.dimtfill !== 'none') {
    const w = emTextWidthOf(t.maskText, t.primaryHeight, family);
    if (w !== null) {
      const { halfW, halfH } = dimTextMaskHalfSize(w, t.primaryHeight, r.style);
      out.push({ kind: 'mask', points: rectLocal(t, halfW, halfH) });
    }
  }
  const glyphs = (text: string, x: number, y: number, em: number, fam: string): void => {
    const ink = emTextInkOf({ text, position: textLocalToWorld(t, x, y), em, rotationDeg, fontFamily: fam, align: 'center', baseline: 'middle' });
    if (!ink) return;
    missing += ink.missingGlyphs;
    out.push({ kind: 'glyphs', commands: ink.commands });
  };
  if (t.inspection) {
    const labelW = emTextWidthOf(t.inspection.label, t.primaryHeight, family) ?? 0;
    const rateW = emTextWidthOf(t.inspection.rateText, t.primaryHeight, family) ?? 0;
    const pill = dimInspectionPillOf(labelW, rateW, t.primaryHeight);
    out.push({ kind: 'stroke', prim: { kind: 'path', points: inspectionPillPath(t, pill.halfW, pill.halfH), closed: true } });
    out.push(segment(textLocalToWorld(t, pill.dividerX, -pill.halfH), textLocalToWorld(t, pill.dividerX, pill.halfH)));
    glyphs(t.inspection.rateText, pill.rateX, 0, pill.rateHeight, 'arial');
  }
  for (const run of t.runs) glyphs(run.text, 0, run.y, run.height, family);
  return missing;
}

function dimensionInkOf(entity: SceneEntityLike, env: SceneInkEnvironment): SceneEntityInk | null {
  const r = resolveDimensionRenderIn(entity as unknown as DimensionEntity, {
    styles: BUILTIN_DIM_STYLE_SOURCE, sceneUnits: env.sceneUnits, drawingScale: env.drawingScale,
    lookup: (id) => env.dimensionsById.get(id), sceneSpan: env.sceneSpan,
  });
  if (!r) return null;
  // DIMATFIT measures the primary label at its em size — in the glyph face, like `ctx.measureText`.
  const primary = dimPrimaryTextOf(r, env.displayUnit);
  const width = primary
    ? emTextWidthOf(primary, dimPrimaryTextHeight(r.style, env.sceneUnits), r.style.textFontFamily || 'arial')
    : null;
  const fit = width !== null ? dimensionFitOf(r, env.sceneUnits, width) : null;
  const plot = dimensionPlotOf(r, env.sceneUnits, fit);
  const pieces: InkPiece[] = [];
  for (const s of plot.lines) pieces.push(segment(s.start, s.end));
  for (const arc of plot.arcs) pieces.push({ kind: 'stroke', prim: arcStroke(arc) });
  for (const stamp of plot.arrows) {
    for (const p of arrowStampWorldPrimitives(stamp)) {
      if (p.kind === 'line') pieces.push(segment(p.a, p.b));
      else if (p.kind === 'polygon') {
        pieces.push(p.solid ? { kind: 'fill-polygon', points: p.points } : { kind: 'stroke', prim: { kind: 'path', points: p.points, closed: true } });
      } else {
        pieces.push(p.solid ? { kind: 'fill-circle', center: p.center, radius: p.radius } : { kind: 'stroke', prim: { kind: 'circle', center: p.center, radius: p.radius } });
      }
    }
  }
  for (const s of plot.centerMark) pieces.push(segment(s.start, s.end));
  if (plot.fitLeader) pieces.push({ kind: 'stroke', prim: { kind: 'path', points: plot.fitLeader, closed: false } });
  const text = dimTextPlotOf(r, plot.textAnchor, env.sceneUnits, env.displayUnit);
  const missingGlyphs = text ? dimensionTextPieces(r, text, pieces) : 0;
  return { pieces, missingGlyphs };
}

// ── The one answer ──────────────────────────────────────────────────────────────────────────────

/**
 * **The ink of one persisted entity**, or `null` when the server does not paint it (unsupported
 * type, malformed data, text without a loaded face). Layer visibility is the CALLER's question.
 */
export function sceneEntityInkOf(
  entity: SceneEntityLike,
  index: number,
  env: SceneInkEnvironment,
): SceneEntityInk | null {
  // The coverage registry DECIDES (one row per canvas type): an excluded type never paints.
  if (!isServerPaintedType(entity.type)) return null;
  if (entity.type === 'text' || entity.type === 'mtext') {
    const ink = sceneEntityTextInk(entity, index);
    return ink ? { pieces: [{ kind: 'glyphs', commands: ink.commands }], missingGlyphs: ink.missingGlyphs } : null;
  }
  if (entity.type === 'dimension') return dimensionInkOf(entity, env);
  const prims = sceneStrokeGeometryOf(entity, { smoothSimplifyTolerance: env.smoothSimplifyTolerance });
  if (prims === null) return null;
  return {
    pieces: prims.map((prim): InkPiece => (prim.kind === 'band' ? { kind: 'fill-polygon', points: prim.points } : { kind: 'stroke', prim })),
    missingGlyphs: 0,
  };
}

// ── Bounds of the ink (the frame of the picture — `publish-ink-bounds`) ───────────────────────

interface Box { minX: number; minY: number; maxX: number; maxY: number }

function grow(b: Box, x: number, y: number): void {
  if (x < b.minX) b.minX = x;
  if (y < b.minY) b.minY = y;
  if (x > b.maxX) b.maxX = x;
  if (y > b.maxY) b.maxY = y;
}

/** Every point of a path, control points too (the §5.1 `forEachInkPoint`: the hull contains the curve). */
function commandPoints(b: Box, commands: readonly WorldPathCommand[]): void {
  forEachInkPoint({ commands, missingGlyphs: 0 }, (p) => grow(b, p.x, p.y));
}

/** Exact box of a visible-CCW arc: both ends + every axis extreme the sweep passes. */
function arcPoints(b: Box, center: Point2D, r: number, startDeg: number, endDeg: number): void {
  let sweep = (endDeg - startDeg) % 360;
  if (sweep <= 0) sweep += 360;
  const at = (deg: number) => grow(b, center.x + r * Math.cos(deg / RADIANS_TO_DEGREES), center.y + r * Math.sin(deg / RADIANS_TO_DEGREES));
  at(startDeg);
  at(startDeg + sweep);
  const first = Math.ceil(startDeg / 90) * 90;
  for (let a = first; a < startDeg + sweep; a += 90) at(a);
}

function strokePoints(b: Box, prim: StrokePrimitive): void {
  switch (prim.kind) {
    case 'path': case 'band': for (const p of prim.points) grow(b, p.x, p.y); return;
    case 'circle': grow(b, prim.center.x - prim.radius, prim.center.y - prim.radius); grow(b, prim.center.x + prim.radius, prim.center.y + prim.radius); return;
    case 'arc': arcPoints(b, prim.center, prim.radius, prim.startDeg, prim.endDeg); return;
    case 'ellipse': {
      const t = prim.rotationDeg / RADIANS_TO_DEGREES;
      const hw = Math.hypot(prim.rx * Math.cos(t), prim.ry * Math.sin(t));
      const hh = Math.hypot(prim.rx * Math.sin(t), prim.ry * Math.cos(t));
      grow(b, prim.center.x - hw, prim.center.y - hh); grow(b, prim.center.x + hw, prim.center.y + hh);
      return;
    }
    case 'curve': commandPoints(b, prim.commands); return;
  }
}

/** The union of world boxes — `null` for none (the ONE union of the frame and the fallback frame). */
export function unionOfInkBoxes(boxes: readonly { min: Point2D; max: Point2D }[]): { min: Point2D; max: Point2D } | null {
  const b: Box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const box of boxes) { grow(b, box.min.x, box.min.y); grow(b, box.max.x, box.max.y); }
  return Number.isFinite(b.minX) ? { min: { x: b.minX, y: b.minY }, max: { x: b.maxX, y: b.maxY } } : null;
}

/** The world box of everything an entity inks (the paper-coloured mask is not ink), or `null`. */
export function sceneInkBoundsOf(ink: SceneEntityInk): { min: Point2D; max: Point2D } | null {
  const b: Box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const piece of ink.pieces) {
    switch (piece.kind) {
      case 'stroke': strokePoints(b, piece.prim); break;
      case 'glyphs': commandPoints(b, piece.commands); break;
      case 'fill-polygon': for (const p of piece.points) grow(b, p.x, p.y); break;
      case 'fill-circle': grow(b, piece.center.x - piece.radius, piece.center.y - piece.radius); grow(b, piece.center.x + piece.radius, piece.center.y + piece.radius); break;
      case 'mask': break;
    }
  }
  return Number.isFinite(b.minX) ? { min: { x: b.minX, y: b.minY }, max: { x: b.maxX, y: b.maxY } } : null;
}
