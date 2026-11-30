// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/subapps/dxf-viewer/rendering/entities/shared/scene-stroke-geometry.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:e24c3d3fa79a271d77a63cdab0d1d8015b0a8f921fead93f5cd6db14b021878f

/**
 * =============================================================================
 * ADR-922 §3.14 — «what does this line-type entity DRAW?» (world-space, the canvas answer)
 * =============================================================================
 *
 * The 2D canvas decides how a polyline looks while it strokes it (`PolylineRenderer`: wide band →
 * bulged arcs → smoothed contour → straight chords). The server raster (thumbnail · publish PNG)
 * had none of it: it skipped `lwpolyline` entirely and drew `polyline` as straight chords even when
 * bulged or smoothed. This module is the ONE decision, returned as WORLD primitives (y up) for both:
 *   - `PolylineRenderer` projects `polylinePlotOf` to the screen and strokes / fills it;
 *   - `services/dxf-raster` serializes `sceneStrokeGeometryOf` to SVG.
 *
 * Every curve comes from the existing SSoT — no new curve math: bulge → `expandPolyline` /
 * `bulgeToPolyline` (`lib/geometry/polyline-bulge`) · smoothed contours → `buildSmoothedDisplayPath`
 * (ADR-650 M3, with the zoom LOD tolerance the caller passes) · wide segments →
 * `buildSegmentWidthBand` (ADR-510 Φ3d) · ellipse / rectangle SSoTs · topo surface
 * footprint rings (ADR-662, the `TopoSurfaceRenderer` outline) · the spline's quadratic chain (`SplineRenderer`).
 *
 * Portable (projected into Cloud Functions, ADR-874): no DOM, no store, no entity runtime guards.
 *
 * @module rendering/entities/shared/scene-stroke-geometry
 */

import type { Point2D } from '../../types/point2d';
import type { WorldPathCommand } from '../../../text-engine/outline/scene-text-ink';
import { expandPolyline, bulgeToPolyline, hasAnyBulge } from './geometry-bulge-utils';
import { hasAnyWidth, resolveSegmentWidth, buildSegmentWidthBand } from './geometry-polyline-width';
import { buildSmoothedDisplayPath } from './geometry-smooth-display';
import { arcVisibleCcwRange } from './geometry-arc-utils';
import { ellipseArcSegments, tessellateEllipseArc } from './geometry-ellipse-utils';
import { calculateMidpoint, rectangleEntityVertices } from './geometry-utils';

/** One drawn piece in world coordinates. */
export type StrokePrimitive =
  /** A stroked path; `closed` ⇒ the last point joins the first. */
  | { readonly kind: 'path'; readonly points: readonly Point2D[]; readonly closed: boolean }
  /** A filled polygon (a wide-polyline band segment). */
  | { readonly kind: 'band'; readonly points: readonly Point2D[] }
  | { readonly kind: 'circle'; readonly center: Point2D; readonly radius: number }
  /** The VISIBLE sweep, counter-clockwise from `startDeg` to `endDeg` (degrees, unnormalised). */
  | { readonly kind: 'arc'; readonly center: Point2D; readonly radius: number; readonly startDeg: number; readonly endDeg: number }
  /** A full ellipse; `rotationDeg` is the WORLD (CCW) rotation of the major axis. */
  | { readonly kind: 'ellipse'; readonly center: Point2D; readonly rx: number; readonly ry: number; readonly rotationDeg: number }
  /** A curved path (M / L / Q / Z) in world coordinates — the spline's quadratic chain. */
  | { readonly kind: 'curve'; readonly commands: readonly WorldPathCommand[] };

/** How the canvas draws a polyline — the branch the renderer takes (priority order). */
export type PolylineCurve = 'width' | 'bulge' | 'smooth' | 'straight';

export interface PolylinePlot {
  readonly curve: PolylineCurve;
  readonly primitives: readonly StrokePrimitive[];
}

/** The polyline fields the decision reads (scene `polyline` · `lwpolyline` · canvas model). */
export interface PolylineShapeLike {
  readonly vertices: readonly Point2D[];
  readonly closed?: boolean;
  readonly bulges?: readonly number[];
  readonly startWidths?: readonly number[];
  readonly endWidths?: readonly number[];
  readonly constantWidth?: number;
  readonly smoothDisplay?: boolean;
}

export interface StrokeGeometryOptions {
  /**
   * Douglas–Peucker tolerance (WORLD units) for smoothed contours — the canvas passes
   * `lodToleranceForScale(view scale)`; a raster passes the same function of ITS scale.
   */
  readonly smoothSimplifyTolerance?: number;
  /**
   * The smoothed-path builder — default the pure `buildSmoothedDisplayPath`. The canvas passes its
   * per-entity cache (`getSmoothedDisplayPath`, ADR-040: no per-frame smoothing on the hot path);
   * both run the SAME function, the cache only memoises it.
   */
  readonly smoothPath?: (vertices: readonly Point2D[], closed: boolean, simplifyTolerance: number) => Point2D[];
}

/** Wide / tapered: one filled band per segment, a zero-width segment strokes its centreline. */
function widthBands(p: PolylineShapeLike, closed: boolean): StrokePrimitive[] {
  const n = p.vertices.length;
  const out: StrokePrimitive[] = [];
  for (let i = 0; i < (closed ? n : n - 1); i += 1) {
    const a = p.vertices[i];
    const b = p.vertices[(i + 1) % n];
    const bulge = p.bulges?.[i] ?? 0;
    const { start, end } = resolveSegmentWidth(i, p.startWidths ? [...p.startWidths] : undefined,
      p.endWidths ? [...p.endWidths] : undefined, p.constantWidth);
    const band = buildSegmentWidthBand(a, b, bulge, start, end);
    out.push(band.length < 3
      ? { kind: 'path', points: bulgeToPolyline(a, b, bulge), closed: false }
      : { kind: 'band', points: band });
  }
  return out;
}

/**
 * **The polyline decision** — the SAME priority as `PolylineRenderer`: width band > bulged arcs >
 * smoothed display > straight chords. Fewer than 2 vertices ⇒ nothing drawn.
 */
export function polylinePlotOf(p: PolylineShapeLike, options: StrokeGeometryOptions = {}): PolylinePlot {
  const closed = p.closed === true;
  if (!p.vertices || p.vertices.length < 2) return { curve: 'straight', primitives: [] };
  const startWidths = p.startWidths ? [...p.startWidths] : undefined;
  const endWidths = p.endWidths ? [...p.endWidths] : undefined;
  if (hasAnyWidth(startWidths, endWidths, p.constantWidth)) {
    return { curve: 'width', primitives: widthBands(p, closed) };
  }
  const bulges = p.bulges ? [...p.bulges] : undefined;
  if (hasAnyBulge(bulges)) {
    // `expandPolyline` already appends the closing segment ⇒ an OPEN path.
    return { curve: 'bulge', primitives: [{ kind: 'path', points: expandPolyline(p.vertices, bulges, closed), closed: false }] };
  }
  if (p.smoothDisplay === true) {
    const tol = options.smoothSimplifyTolerance ?? 0;
    const points = options.smoothPath
      ? options.smoothPath(p.vertices, closed, tol)
      : buildSmoothedDisplayPath(p.vertices, closed, { simplifyTolerance: tol });
    return { curve: 'smooth', primitives: [{ kind: 'path', points, closed: false }] };
  }
  return { curve: 'straight', primitives: [{ kind: 'path', points: p.vertices, closed }] };
}

// ── Scene entities (the persisted `SceneModel` shapes, read structurally) ─────────────────────

type Rec = Readonly<Record<string, unknown>>;

function isPoint(v: unknown): v is Point2D {
  if (typeof v !== 'object' || v === null) return false;
  const p = v as Rec;
  return typeof p.x === 'number' && typeof p.y === 'number' && Number.isFinite(p.x) && Number.isFinite(p.y);
}

function pointsOf(v: unknown): Point2D[] | null {
  return Array.isArray(v) && v.every(isPoint) ? (v as Point2D[]) : null;
}

function numbersOf(v: unknown): number[] | undefined {
  return Array.isArray(v) && v.every((n) => typeof n === 'number') ? (v as number[]) : undefined;
}

function num(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

function polylineOf(e: Rec, options: StrokeGeometryOptions): StrokePrimitive[] | null {
  const vertices = pointsOf(e.vertices);
  if (!vertices) return null;
  return [...polylinePlotOf({
    vertices, closed: e.closed === true, bulges: numbersOf(e.bulges), startWidths: numbersOf(e.startWidths),
    endWidths: numbersOf(e.endWidths), constantWidth: num(e.constantWidth), smoothDisplay: e.smoothDisplay === true,
  }, options).primitives];
}

function arcOf(e: Rec): StrokePrimitive[] | null {
  const r = num(e.radius);
  const s = num(e.startAngle);
  const en = num(e.endAngle);
  if (!isPoint(e.center) || r === undefined || !(r > 0) || s === undefined || en === undefined) return null;
  // ArcRenderer draws with a Y-flip: `counterclockwise === true` ⇒ the visible CCW range is end→start.
  const { start, end } = arcVisibleCcwRange(s, en, e.counterclockwise === true);
  return [{ kind: 'arc', center: e.center, radius: r, startDeg: start, endDeg: end }];
}

/**
 * EllipseRenderer: an elliptical ARC is tessellated in world space (`ellipseArcSegments`); a FULL
 * ellipse is the native `ctx.ellipse` after `ctx.rotate(degToRad(rotation))` — in the y-down screen
 * frame, i.e. a WORLD rotation of `−rotation`. The raster draws what the screen shows.
 */
function ellipseOf(e: Rec): StrokePrimitive[] | null {
  const major = num(e.majorAxis);
  const minor = num(e.minorAxis);
  if (!isPoint(e.center) || major === undefined || minor === undefined || !(major > 0) || !(minor > 0)) return null;
  const rotation = num(e.rotation) ?? 0;
  const startParam = num(e.startParam);
  const endParam = num(e.endParam);
  if (startParam === undefined || endParam === undefined) {
    return [{ kind: 'ellipse', center: e.center, rx: major, ry: minor, rotationDeg: -rotation }];
  }
  const pts = tessellateEllipseArc(
    { center: e.center, majorAxis: major, minorAxis: minor, rotation, startParam, endParam },
    ellipseArcSegments(startParam, endParam),
  );
  return pts.length >= 2 ? [{ kind: 'path', points: pts, closed: false }] : null;
}

/**
 * SplineRenderer: through the control points as a chain of quadratic curves, each control point
 * pulling toward the midpoint of the next span, a straight run into the last point, closed on request.
 */
export function splineCurveOf(controlPoints: readonly Point2D[], closed: boolean): WorldPathCommand[] {
  if (controlPoints.length < 2) return [];
  const out: WorldPathCommand[] = [{ type: 'M', p: controlPoints[0] }];
  if (controlPoints.length === 2) {
    out.push({ type: 'L', p: controlPoints[1] });
    return out;
  }
  for (let i = 1; i < controlPoints.length - 1; i++) {
    out.push({ type: 'Q', c: controlPoints[i], p: calculateMidpoint(controlPoints[i], controlPoints[i + 1]) });
  }
  out.push({ type: 'L', p: controlPoints[controlPoints.length - 1] });
  if (closed) out.push({ type: 'Z' });
  return out;
}

function topoFootprintOf(e: Rec): StrokePrimitive[] | null {
  if (!Array.isArray(e.footprint)) return null;
  const out: StrokePrimitive[] = [];
  for (const ring of e.footprint) {
    const pts = pointsOf(ring);
    // TopoSurfaceRenderer: every ring of ≥2 points, closed.
    if (pts && pts.length >= 2) out.push({ kind: 'path', points: pts, closed: true });
  }
  return out;
}

/**
 * **What a persisted line-type entity draws**, in world coordinates. `null` ⇒ not a line type, or
 * malformed (the caller COUNTS it — never silently drops it); `[]` ⇒ well-formed but draws nothing.
 */
export function sceneStrokeGeometryOf(
  entity: { readonly type: string },
  options: StrokeGeometryOptions = {},
): readonly StrokePrimitive[] | null {
  const e = entity as Rec;
  switch (entity.type) {
    case 'line':
      return isPoint(e.start) && isPoint(e.end) ? [{ kind: 'path', points: [e.start, e.end], closed: false }] : null;
    case 'polyline':
    case 'lwpolyline':
      return polylineOf(e, options);
    case 'circle': {
      const r = num(e.radius);
      return isPoint(e.center) && r !== undefined && r > 0 ? [{ kind: 'circle', center: e.center, radius: r }] : null;
    }
    case 'arc':
      return arcOf(e);
    case 'ellipse':
      return ellipseOf(e);
    case 'spline': {
      const cps = pointsOf(e.controlPoints);
      if (!cps || cps.length < 2) return null;
      return [{ kind: 'curve', commands: splineCurveOf(cps, e.closed === true) }];
    }
    case 'rectangle':
    case 'rect': {
      const verts = rectangleEntityVertices(e as Parameters<typeof rectangleEntityVertices>[0]);
      const finite = verts.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
      return finite && verts.length >= 3 ? [{ kind: 'path', points: verts, closed: true }] : null;
    }
    case 'topo-surface':
      return topoFootprintOf(e);
    default:
      return null;
  }
}
