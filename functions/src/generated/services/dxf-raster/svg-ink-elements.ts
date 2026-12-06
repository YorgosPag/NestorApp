// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/services/dxf-raster/svg-ink-elements.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:18c0acf47818c8474652936e2cc4beb6d10d3c8234ff3fa0e625f378e65d881c

/**
 * ADR-922 §3.14 — one ink piece (world, y up) → one SVG element (canvas px, y down).
 *
 * The serializer's only drawing vocabulary. Each piece is the canvas's own world-space plan
 * (`scene-entity-ink`), so this file decides nothing about WHAT is drawn — only how a world shape
 * is written in SVG 1.1 for resvg:
 *   - arcs: the plan gives the VISIBLE counter-clockwise sweep in world (y up). Under the y-flip a
 *     world-CCW sweep runs toward DECREASING SVG angle ⇒ `sweep-flag = 0` (the canvas draws the same
 *     arc as `ctx.arc(…, −start, −end, true)`). A full turn is two half arcs (one SVG arc cannot);
 *   - ellipses: SVG `rotate()` is clockwise on screen ⇒ a world CCW rotation θ is `rotate(−θ)`;
 *   - glyphs: non-zero fill of the outline path (`svgPathDataOf`), as resvg / the canvas fill it;
 *   - the DIMTFILL mask is filled with the PAPER colour, exactly what the canvas mask does on paper.
 *
 * Projected into Cloud Functions (ADR-874 · CHECK 3.93) — relative imports of projected modules only.
 *
 * @module services/dxf-raster/svg-ink-elements
 */

import type { Point2D } from '../../subapps/dxf-viewer/rendering/types/point2d';
import type { StrokePrimitive } from '../../subapps/dxf-viewer/rendering/entities/shared/scene-stroke-geometry';
import type { InkPen, InkPiece } from './scene-entity-ink';
import type { PlotColorRole, PlottedPaint } from '../../subapps/dxf-viewer/config/print-color-policy';
import { degToRad } from '../../lib/geometry/angle';
import { svgPathDataOf } from './svg-text-ink';

/** World → SVG canvas, as the serializer frames it. */
export interface SvgPen {
  readonly tx: (x: number) => number;
  readonly ty: (y: number) => number;
  readonly fmt: (n: number) => number;
  /** Canvas px per world unit. */
  readonly scale: number;
  readonly strokeWidth: number;
  /** The paper colour (DIMTFILL masks). */
  readonly background: string;
  /** ADR-922 §3.15 B0 — a RAW piece colour → paper colour + opacity, under the raster's ONE plot policy. */
  readonly plotPaint: (raw: string | null, role: PlotColorRole) => PlottedPaint;
  /** ADR-922 §3.15 B0 — paper ISO mm → px of this raster (never below the hairline `strokeWidth`). */
  readonly paperWidthPx: (mm: number) => number;
}

/** The paint of a piece: its own pen colour when it carries one, else the entity's (opaque) layer ink. */
function paintOf(pen: SvgPen, piecePen: InkPen | undefined, layerInk: string): PlottedPaint {
  return piecePen?.color !== undefined ? pen.plotPaint(piecePen.color, piecePen.role ?? 'ink') : { hex: layerInk, alpha: 1 };
}

/**
 * `fill="…"` / `stroke="…"` + the SVG 1.1 opacity attribute when the paint is translucent (a BIM body tint).
 * Opaque paint writes the colour alone ⇒ every piece without a pen stays byte-identical to §3.14.
 */
function paintAttr(attr: 'fill' | 'stroke', paint: PlottedPaint, pen: SvgPen): string {
  return paint.alpha < 1 ? `${attr}="${paint.hex}" ${attr}-opacity="${pen.fmt(paint.alpha)}"` : `${attr}="${paint.hex}"`;
}

/** The width of a stroke piece: its own paper pen when it carries one, else the raster hairline. */
function widthOf(pen: SvgPen, piecePen: InkPen | undefined): number {
  return piecePen?.widthMm !== undefined ? pen.fmt(pen.paperWidthPx(piecePen.widthMm)) : pen.strokeWidth;
}


function at(pen: SvgPen, p: Point2D): string {
  return `${pen.fmt(pen.tx(p.x))} ${pen.fmt(pen.ty(p.y))}`;
}

function pointsAttr(pen: SvgPen, points: readonly Point2D[]): string {
  return points.map((p) => `${pen.fmt(pen.tx(p.x))},${pen.fmt(pen.ty(p.y))}`).join(' ');
}

/** `M` to the start + one or two SVG arc segments along the visible CCW sweep. */
function arcData(pen: SvgPen, center: Point2D, radius: number, startDeg: number, endDeg: number): string {
  let sweep = (endDeg - startDeg) % 360;
  if (sweep <= 0) sweep += 360;
  const r = pen.fmt(radius * pen.scale);
  const point = (deg: number): Point2D => ({ x: center.x + radius * Math.cos(degToRad(deg)), y: center.y + radius * Math.sin(degToRad(deg)) });
  const parts = [`M ${at(pen, point(startDeg))}`];
  // A single SVG arc cannot close on itself: split a (near-)full turn in two.
  const legs = sweep > 359.999 ? [sweep / 2, sweep / 2] : [sweep];
  let from = startDeg;
  for (const leg of legs) {
    from += leg;
    parts.push(`A ${r} ${r} 0 ${leg > 180 ? 1 : 0} 0 ${at(pen, point(from))}`);
  }
  return parts.join(' ');
}

function strokeElement(prim: StrokePrimitive, stroke: PlottedPaint, width: number, pen: SvgPen): string | null {
  const paint = `${paintAttr('stroke', stroke, pen)} stroke-width="${width}" fill="none"`;
  switch (prim.kind) {
    case 'path':
      if (prim.points.length < 2) return null;
      if (prim.points.length === 2 && !prim.closed) {
        const [a, b] = prim.points;
        return `<line x1="${pen.fmt(pen.tx(a.x))}" y1="${pen.fmt(pen.ty(a.y))}" x2="${pen.fmt(pen.tx(b.x))}" y2="${pen.fmt(pen.ty(b.y))}" ${paint}/>`;
      }
      return `<${prim.closed ? 'polygon' : 'polyline'} points="${pointsAttr(pen, prim.points)}" ${paint}/>`;
    case 'band':
      return prim.points.length >= 3 ? `<polygon points="${pointsAttr(pen, prim.points)}" ${paintAttr('fill', stroke, pen)} stroke="none"/>` : null;
    case 'circle':
      return `<circle cx="${pen.fmt(pen.tx(prim.center.x))}" cy="${pen.fmt(pen.ty(prim.center.y))}" r="${pen.fmt(prim.radius * pen.scale)}" ${paint}/>`;
    case 'arc':
      return `<path d="${arcData(pen, prim.center, prim.radius, prim.startDeg, prim.endDeg)}" ${paint}/>`;
    case 'ellipse': {
      const cx = pen.fmt(pen.tx(prim.center.x));
      const cy = pen.fmt(pen.ty(prim.center.y));
      return `<ellipse cx="${cx}" cy="${cy}" rx="${pen.fmt(prim.rx * pen.scale)}" ry="${pen.fmt(prim.ry * pen.scale)}" transform="rotate(${pen.fmt(-prim.rotationDeg)} ${cx} ${cy})" ${paint}/>`;
    }
    case 'curve': {
      const d = svgPathDataOf(prim.commands, (p) => at(pen, p));
      return d ? `<path d="${d}" ${paint}/>` : null;
    }
  }
}

/** **One ink piece as SVG**, or `null` when it leaves nothing to draw. */
export function svgElementOf(piece: InkPiece, stroke: string, pen: SvgPen): string | null {
  switch (piece.kind) {
    case 'stroke':
      return strokeElement(piece.prim, paintOf(pen, piece.pen, stroke), widthOf(pen, piece.pen), pen);
    case 'glyphs': {
      // ADR-922 §5.1 — fill with the SAME paper ink as the lines (CHECK 3.103): glyphs are ink, not a second palette.
      const d = svgPathDataOf(piece.commands, (p) => at(pen, p));
      return d ? `<path d="${d}" fill="${stroke}" stroke="none"/>` : null;
    }
    case 'fill-polygon':
      return piece.points.length >= 3 ? `<polygon points="${pointsAttr(pen, piece.points)}" ${paintAttr('fill', paintOf(pen, piece.pen, stroke), pen)} stroke="none"/>` : null;
    case 'fill-circle':
      return `<circle cx="${pen.fmt(pen.tx(piece.center.x))}" cy="${pen.fmt(pen.ty(piece.center.y))}" r="${pen.fmt(piece.radius * pen.scale)}" fill="${stroke}" stroke="none"/>`;
    case 'mask':
      return `<polygon points="${pointsAttr(pen, piece.points)}" fill="${pen.background}" stroke="none"/>`;
  }
}
