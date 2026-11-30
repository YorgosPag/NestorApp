// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/subapps/dxf-viewer/systems/dimensions/dimension-plot.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:2868165514c962e09e15b0e9b171ccfa4838727211031d53b6cf8daa87ea44c2

/**
 * =============================================================================
 * ADR-362 · ADR-922 §3.14 — THE ONE «what does this dimension draw?» (world-space plan)
 * =============================================================================
 *
 * The canvas `DimensionRenderer` used to take every drawing decision inline while it stroked:
 * which extension lines survive `suppressExtLine*`, where the dim line starts when the arrow is a
 * leader block, whether DIMATFIT pushed the arrows outside (and the stubs they rest on), where the
 * fit leader runs, which side keeps an arrowhead. The server raster (thumbnail · publish PNG) had
 * NONE of that and skipped dimensions entirely. A second implementation would have drifted, so the
 * decisions are now ONE pure function producing a plan in WORLD coordinates (y up):
 *
 *   - `DimensionRenderer` (canvas) projects the plan to the screen and strokes it with the per-part
 *     DIMSTYLE stroke (colour · lineweight · linetype) — glow, grips and hit-test stay its own;
 *   - `services/dxf-raster` (server, Cloud Functions + Next) serializes the SAME plan to SVG.
 *
 * Every geometric answer comes from the existing SSoTs — this module computes nothing new:
 * `buildDimensionGeometry` (via `resolveDimensionRenderIn`), `computeManualBreaks` (DIMBREAK),
 * `resolveDimLineInsets` / `insetDimLineSegments` / `resolveLeaderArrowDir` (leader arrows),
 * `assembleDimFit` (DIMATFIT), `resolveArrowBlockNames` / `getArrowheadBlock` (arrowheads),
 * `computeCenterMarkGeometry` (DIMCEN).
 *
 * 🔑 Arrowheads are placed exactly as the canvas stamps them (`renderArrowhead`: rotate by the
 * negated angle in a y-DOWN plane). In world terms that is the block's local y MIRRORED — so an
 * asymmetric block (oblique, open-slanted) comes out the way the screen shows it. Note this is NOT
 * what the DXF block export (`placeArrowheadBlock`, y-up) does; the raster follows the SCREEN.
 *
 * Portable (projected into Cloud Functions, ADR-874): no DOM, no store, no React.
 *
 * @module systems/dimensions/dimension-plot
 */

import type { Point2D } from '../../rendering/types/point2d';
import type { DimLineSegment } from './dim-geometry-builder';
import type { ResolvedDimensionRender } from './dim-render-resolve';
import type { SceneUnits } from '../../utils/scene-units';
import { paperHeightToModel } from '../../utils/annotation-scale';
import { computeManualBreaks, type DimBreakResult } from './dim-manual-breaks';
import { assembleDimFit, type AssembledDimFit } from './builders/dim-fit-assemble';
import { getArrowheadBlock, resolveArrowBlockNames, type ArrowheadPrimitive } from './dim-arrowhead-blocks';
import {
  hasLeaderArrows,
  insetDimLineSegments,
  resolveDimLineInsets,
  resolveLeaderArrowDir,
} from '../../rendering/entities/dimension/dim-leader-arrow';
import { computeCenterMarkGeometry } from './center-mark-builder';

/** Which DIMSTYLE stroke a piece is drawn with (the canvas picks colour/lineweight/linetype by part). */
export type DimPlotPart = 'ext' | 'dim' | 'center';

export interface DimPlotSegment {
  readonly part: DimPlotPart;
  readonly start: Point2D;
  readonly end: Point2D;
}

/** The angular dimension arc — unwrapped radians, the SIGN of `end − start` is the direction. */
export interface DimPlotArc {
  readonly center: Point2D;
  readonly radius: number;
  readonly startRad: number;
  readonly endRad: number;
}

/** One arrowhead to stamp: the block, its tip, its (outward) direction and one unit in world. */
export interface DimArrowStamp {
  readonly blockName: string;
  readonly anchor: Point2D;
  readonly direction: Point2D;
  readonly side: 1 | 2;
  /** World length of one block unit (= DIMASZ paper mm → model, the canvas `unitPx` ÷ view scale). */
  readonly unitWorld: number;
}

export interface DimensionPlot {
  /** Extension lines → dim line / leader → stubs, in canvas draw order. */
  readonly lines: readonly DimPlotSegment[];
  readonly arcs: readonly DimPlotArc[];
  /** Non-suppressed arrowheads only. */
  readonly arrows: readonly DimArrowStamp[];
  /** DIMTMOVE=1 leader from the dim line to the moved-out text (drawn with the dim-line stroke). */
  readonly fitLeader: readonly Point2D[] | null;
  /** DIMCEN cross / extension lines (radial only). */
  readonly centerMark: readonly DimPlotSegment[];
  /** The world anchor the text is drawn at (DIMATFIT may move it outside). */
  readonly textAnchor: Point2D;
}

/** Shortest direction this file treats as «an arrow is here» (mirror of the arrowhead renderer). */
const ARROW_DIRECTION_EPSILON = 1e-9;

/**
 * DIMATFIT for a resolved dimension, given the primary text's WIDTH IN WORLD UNITS. The canvas
 * measures with `ctx.measureText` (px ÷ view scale), the server with the glyph outlines — the
 * decision itself is the one `assembleDimFit`. `null` for radial / ordinate (no DIMATFIT).
 */
export function dimensionFitOf(
  r: ResolvedDimensionRender,
  sceneUnits: SceneUnits,
  primaryTextWidthWorld: number,
): AssembledDimFit | null {
  const geom = r.geometry;
  if (geom.kind === 'radial') return null;
  if (geom.kind === 'linear' && r.entity.dimensionType === 'ordinate') return null;
  return assembleDimFit({
    geometry: geom, style: r.style, sceneUnits, viewScale: 1, measuredWidthPx: primaryTextWidthWorld,
  });
}

/** DIMBREAK — the persisted manual break points of the entity, applied with the geometry style. */
export function dimensionBreaksOf(r: ResolvedDimensionRender): DimBreakResult | undefined {
  return r.entity.manualBreaks ? computeManualBreaks(r.geometry, r.entity.manualBreaks, r.geoStyle) : undefined;
}

function extensionLines(r: ResolvedDimensionRender, breaks: DimBreakResult | undefined): DimPlotSegment[] {
  const g = r.geometry;
  if (g.kind !== 'linear' && g.kind !== 'angular') return [];
  const out: DimPlotSegment[] = [];
  const push = (segs: readonly DimLineSegment[]) => { for (const s of segs) out.push({ part: 'ext', ...s }); };
  if (g.extLine1 && !r.style.suppressExtLine1) push(breaks?.extLine1Segments ?? [g.extLine1]);
  if (g.extLine2 && !r.style.suppressExtLine2) push(breaks?.extLine2Segments ?? [g.extLine2]);
  return out;
}

function outsideStubs(a1: Point2D, d1: Point2D, a2: Point2D, d2: Point2D, arrowSize: number): DimPlotSegment[] {
  const len = 2 * arrowSize;
  return [
    { part: 'dim', start: a1, end: { x: a1.x + d1.x * len, y: a1.y + d1.y * len } },
    { part: 'dim', start: a2, end: { x: a2.x + d2.x * len, y: a2.y + d2.y * len } },
  ];
}

function linearDimLine(
  r: ResolvedDimensionRender, units: SceneUnits, breaks: DimBreakResult | undefined, fit: AssembledDimFit | null,
): DimPlotSegment[] {
  const g = r.geometry;
  if (g.kind !== 'linear' || r.style.suppressDimLine1 || r.style.suppressDimLine2) return [];
  // ADR-608 — leader-carrying arrows pull the dim line back to where their leaders end.
  const { inset1, inset2 } = resolveDimLineInsets(r.style, units);
  const hasLeader = inset1 > 0 || inset2 > 0;
  const out: DimPlotSegment[] = [];
  // ADR-362 Phase M — no inside line only when text AND arrows go outside and DIMTOFL is off.
  if (hasLeader || !fit || fit.fit.drawDimLineInside) {
    const segs = breaks?.dimLineSegments ?? [g.dimLine];
    for (const s of insetDimLineSegments(segs, g.dimLine.start, g.dimLine.end, inset1, inset2)) {
      out.push({ part: 'dim', ...s });
    }
  }
  if (fit?.fit.arrowsOutside && !hasLeader) {
    out.push(...outsideStubs(g.dimLine.start, g.arrowDirection1, g.dimLine.end, g.arrowDirection2, fit.arrowSize));
  }
  return out;
}

function dimLineOrLeader(
  r: ResolvedDimensionRender, units: SceneUnits, breaks: DimBreakResult | undefined, fit: AssembledDimFit | null,
): { lines: DimPlotSegment[]; arcs: DimPlotArc[] } {
  const g = r.geometry;
  switch (g.kind) {
    case 'linear':
      return { lines: linearDimLine(r, units, breaks, fit), arcs: [] };
    case 'angular': {
      // The arc IS the dimension — always drawn; stubs when DIMATFIT flips the arrows outside.
      const arcs = [{ center: g.arcCenter, radius: g.arcRadius, startRad: g.arcStartAngle, endRad: g.arcEndAngle }];
      const lines = fit?.fit.arrowsOutside
        ? outsideStubs(g.arrowAnchor1, g.arrowDirection1, g.arrowAnchor2, g.arrowDirection2, fit.arrowSize)
        : [];
      return { lines, arcs };
    }
    case 'radial': {
      const segs: DimLineSegment[] = breaks?.leaderSegments
        ? [...breaks.leaderSegments]
        : g.leaderPath.slice(1).map((p, i) => ({ start: g.leaderPath[i], end: p }));
      return { lines: segs.map((s) => ({ part: 'dim' as const, ...s })), arcs: [] };
    }
  }
}

function arrowStamps(r: ResolvedDimensionRender, units: SceneUnits, fit: AssembledDimFit | null): DimArrowStamp[] {
  const g = r.geometry;
  const unitWorld = paperHeightToModel(r.style.dimasz, r.style.dimscale, units);
  const { block1, block2 } = resolveArrowBlockNames(r.style);
  // ADR-608 — leader arrows use a DETERMINISTIC inward direction, immune to the DIMATFIT flip.
  const hasLeader = hasLeaderArrows(r.style);
  const dir1 = resolveLeaderArrowDir(hasLeader, g.arrowDirection1, fit?.placement.arrowDirection1 ?? g.arrowDirection1);
  const dir2 = resolveLeaderArrowDir(hasLeader, g.arrowDirection2, fit?.placement.arrowDirection2 ?? g.arrowDirection2);
  const out: DimArrowStamp[] = [];
  if (!r.style.suppressArrow1) out.push({ blockName: block1, anchor: g.arrowAnchor1, direction: dir1, side: 1, unitWorld });
  if (!r.style.suppressArrow2) out.push({ blockName: block2, anchor: g.arrowAnchor2, direction: dir2, side: 2, unitWorld });
  return out;
}

function centerMarkOf(r: ResolvedDimensionRender): DimPlotSegment[] {
  const g = r.geometry;
  if (g.kind !== 'radial') return [];
  const { centerMarkExtent, centerPoint, measurementValue } = g;
  if (!centerMarkExtent || !centerPoint) return [];
  const m = computeCenterMarkGeometry(centerPoint, measurementValue, centerMarkExtent, r.style.dimscale);
  return [...m.crossLines, ...m.extLines].map((s) => ({ part: 'center' as const, ...s }));
}

/** **The plan** of one resolved dimension — everything both renderers draw except text glyphs. */
export function dimensionPlotOf(
  r: ResolvedDimensionRender,
  sceneUnits: SceneUnits,
  fit: AssembledDimFit | null,
  breaks: DimBreakResult | undefined = dimensionBreaksOf(r),
): DimensionPlot {
  const main = dimLineOrLeader(r, sceneUnits, breaks, fit);
  const path = fit?.placement.leaderPath;
  return {
    lines: [...extensionLines(r, breaks), ...main.lines],
    arcs: main.arcs,
    arrows: arrowStamps(r, sceneUnits, fit),
    fitLeader: path && path.length >= 2 ? path : null,
    centerMark: centerMarkOf(r),
    textAnchor: fit && fit.fit.textOutside ? fit.placement.textAnchor : r.geometry.textAnchor,
  };
}

// ─── Arrowheads in world space (the canvas stamp, mirrored into y-up) ─────────────────────────

/** One stamped arrowhead primitive in world coordinates. */
export type WorldArrowPrimitive =
  | { readonly kind: 'line'; readonly a: Point2D; readonly b: Point2D }
  | { readonly kind: 'polygon'; readonly points: readonly Point2D[]; readonly solid: boolean }
  | { readonly kind: 'circle'; readonly center: Point2D; readonly radius: number; readonly solid: boolean };

/**
 * The world primitives of one stamp — the exact image of the canvas `renderArrowhead`
 * (translate · rotate(−θ) · [rotate(π) on a flipped 2nd arrow] · scale(u) in a y-DOWN plane),
 * which in y-up world is `anchor + R(θ [+π]) · u · (x, −y)`.
 */
export function arrowStampWorldPrimitives(stamp: DimArrowStamp): WorldArrowPrimitive[] {
  const { direction: d, anchor, unitWorld: u } = stamp;
  if (Math.hypot(d.x, d.y) < ARROW_DIRECTION_EPSILON) return [];
  const block = getArrowheadBlock(stamp.blockName);
  const flip = stamp.side === 2 && block.flipOnSecondArrow;
  const angle = Math.atan2(d.y, d.x) + (flip ? Math.PI : 0);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const place = (p: readonly [number, number]): Point2D => {
    const x = p[0] * u;
    const y = -p[1] * u;
    return { x: anchor.x + x * cos - y * sin, y: anchor.y + x * sin + y * cos };
  };
  return block.geometry.map((prim: ArrowheadPrimitive): WorldArrowPrimitive => {
    switch (prim.kind) {
      case 'line': return { kind: 'line', a: place(prim.from), b: place(prim.to) };
      case 'triangle': return { kind: 'polygon', points: [place(prim.v1), place(prim.v2), place(prim.v3)], solid: prim.solid };
      case 'circle': return { kind: 'circle', center: place(prim.center), radius: prim.radius * u, solid: prim.solid };
    }
  });
}
