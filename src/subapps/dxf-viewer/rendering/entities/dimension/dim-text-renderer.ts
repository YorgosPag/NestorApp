/**
 * ADR-362 Phase C1 — DIMSTYLE-driven text rendering (canvas painter).
 *
 * WHAT is drawn and WHERE — the label (DIMLFAC → DIMRND → DIMLUNIT → DIMDSEP → DIMPOST, R/Ø prefix,
 * tolerance / limits stacks, alternate units), the DIMTAD offset and every stack offset — is the
 * world-space plan of `systems/dimensions/dim-text-plot` (ADR-922 §3.14), shared with the server
 * raster. This module only PAINTS that plan: world → screen px, `buildUIFont`, `fillText`, plus the
 * two pieces that need a live text measurement — the DIMTFILL mask and the ASME inspection pill.
 */

import type { DimensionEntity, DimStyle } from '../../../types/dimension';
import type { DimGeometry } from '../../../systems/dimensions/dim-geometry-builder';
import {
  dimInspectionPillOf,
  dimPrimaryTextHeight,
  dimPrimaryTextOf,
  dimTextMaskHalfSize,
  dimTextPlotOf,
  type DimTextInspection,
} from '../../../systems/dimensions/dim-text-plot';
import { displayUnitState } from '../../../config/display-unit-state';
import { resolveDimColorTC } from './dim-color-resolver';
import { buildUIFont } from '../../../config/text-rendering-config';
import { HOVER_HIGHLIGHT } from '../../../config/color-config';
import { liveDrawingSurfaceHex } from '../../../config/adaptive-entity-color';
import type { Point2D, ViewTransform } from '../../types/Types';
import { CoordinateTransforms } from '../../core/CoordinateTransforms';
// ADR-362 Round 5 — paper-mm DIMSTYLE values must be converted to scene world
// units before view-scale, otherwise meters/cm scenes draw text at the world-unit
// size of the paper-mm number (huge).
import { type SceneUnits } from '../../../utils/scene-units';

interface DimTextRenderParams {
  readonly entity: DimensionEntity;
  readonly geometry: DimGeometry;
  readonly style: DimStyle;
  readonly transform: ViewTransform;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly layerColour: string | undefined;
  /** Canvas background color for DIMTFILL='backgroundColor' mode. Defaults to AutoCAD dark. */
  readonly canvasBackground?: string;
  /**
   * ADR-362 Round 5 — active scene unit system. Drives the paper-mm →
   * world-unit conversion for `dimtxt` (and the alternate/tolerance heights
   * derived from it) before the view-scale multiplier. Defaults to `'mm'` so
   * tests + legacy mm-baked DXFs keep their historical behaviour.
   */
  readonly sceneUnits?: SceneUnits;
  readonly hovered?: boolean;
  /**
   * ADR-362 Phase M — text-fit override. When set, the primary text is drawn at
   * this WORLD anchor instead of `geometry.textAnchor` (used when DIMATFIT moves
   * the text outside the extension lines). Absent = current behaviour.
   */
  readonly textAnchorOverride?: Point2D;
}

/** Fallback width when the context cannot measure (jsdom without canvas). */
function measureWidthPx(ctx: CanvasRenderingContext2D, text: string, heightPx: number): number {
  return ctx.measureText ? ctx.measureText(text).width : text.length * heightPx * 0.6;
}

/**
 * ADR-362 Phase M — measure the primary label the SAME way `renderDimensionText`
 * fonts it (same text, same height, `buildUIFont`), so the DIMATFIT «does it fit?» decision uses
 * the exact rendered width. `null` when there is no primary text. Width is in screen px; the caller
 * divides by `transform.scale` to reach scene units.
 */
export function measureDimPrimaryText(
  ctx: CanvasRenderingContext2D,
  params: DimTextRenderParams,
): { text: string; widthPx: number } | null {
  const sceneUnits = params.sceneUnits ?? 'mm';
  const text = dimPrimaryTextOf(params, displayUnitState.getUnit());
  if (!text) return null;
  const heightPx = dimPrimaryTextHeight(params.style, sceneUnits) * params.transform.scale;
  ctx.save();
  ctx.font = buildUIFont(heightPx, params.style.textFontFamily || 'arial');
  const widthPx = measureWidthPx(ctx, text, heightPx);
  ctx.restore();
  return { text, widthPx };
}

/** DIMTFILL background mask behind the primary label (drawn before the text, in the text frame). */
function drawTextBackgroundMask(
  ctx: CanvasRenderingContext2D,
  text: string,
  primaryHeight: number,
  style: DimStyle,
  layerColour: string | undefined,
  canvasBackground: string | undefined,
): void {
  if (style.dimtfill === 'none') return;
  const fillColor =
    style.dimtfill === 'customColor'
      // ADR-608 — true-color companion wins (exact hex); ACI is the DXF degrade.
      ? resolveDimColorTC(style.dimtfillclrTrueColor, style.dimtfillclr, layerColour)
      // ADR-608 — «Φόντο σχεδίου»: the LIVE Nestor 2D canvas colour (SSoT), never a hardcoded dark.
      : (canvasBackground ?? liveDrawingSurfaceHex());
  const { halfW, halfH } = dimTextMaskHalfSize(measureWidthPx(ctx, text, primaryHeight), primaryHeight, style);
  ctx.save();
  ctx.fillStyle = fillColor;
  ctx.fillRect(-halfW, -halfH, halfW * 2, halfH * 2);
  ctx.restore();
}

/** ASME inspection frame (pill) + rate label, geometry from the shared `dimInspectionPillOf`. */
function drawInspectionMarker(
  ctx: CanvasRenderingContext2D,
  inspection: DimTextInspection,
  primaryHeight: number,
  colour: string,
): void {
  const labelW = measureWidthPx(ctx, inspection.label, primaryHeight);
  const rateW = measureWidthPx(ctx, inspection.rateText, primaryHeight);
  const pill = dimInspectionPillOf(labelW, rateW, primaryHeight);
  ctx.save();
  ctx.strokeStyle = colour;
  ctx.lineWidth = Math.max(primaryHeight * 0.06, 0.5);
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(-pill.halfW, 0, pill.halfH, Math.PI / 2, -Math.PI / 2, true);
  ctx.lineTo(pill.halfW, -pill.halfH);
  ctx.arc(pill.halfW, 0, pill.halfH, -Math.PI / 2, Math.PI / 2, false);
  ctx.lineTo(-pill.halfW, pill.halfH);
  ctx.closePath();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(pill.dividerX, -pill.halfH);
  ctx.lineTo(pill.dividerX, pill.halfH);
  ctx.stroke();
  ctx.font = buildUIFont(pill.rateHeight, 'arial');
  ctx.textBaseline = 'middle';
  ctx.fillText(inspection.rateText, pill.rateX, 0);
  ctx.restore();
}

export function renderDimensionText(
  ctx: CanvasRenderingContext2D,
  params: DimTextRenderParams,
): void {
  const sceneUnits = params.sceneUnits ?? 'mm';
  const plot = dimTextPlotOf(
    params, params.textAnchorOverride ?? params.geometry.textAnchor, sceneUnits, displayUnitState.getUnit(),
  );
  if (!plot) return;
  const scale = params.transform.scale;
  const screenAnchor = CoordinateTransforms.worldToScreen(plot.anchor, params.transform, params.viewport);
  const primaryHeight = plot.primaryHeight * scale;
  const colour = params.hovered
    ? HOVER_HIGHLIGHT.ENTITY.glowColor
    : resolveDimColorTC(params.style.dimclrtTrueColor, params.style.dimclrt, params.layerColour);
  const fontFamily = params.style.textFontFamily || 'arial';

  ctx.save();
  ctx.translate(screenAnchor.x, screenAnchor.y);
  // DXF angles are CCW, canvas is CW with Y-flip → negate (matches TextRenderer note).
  ctx.rotate(-plot.rotation);
  ctx.translate(0, plot.tadOffset * scale); // DIMTAD vertical placement (above/centered/below)
  ctx.font = buildUIFont(primaryHeight, fontFamily);
  ctx.textAlign = 'center';
  // ADR-362 Phase K3 — DIMTFILL background mask drawn before the text.
  if (plot.maskText) {
    drawTextBackgroundMask(ctx, plot.maskText, primaryHeight, params.style, params.layerColour, params.canvasBackground);
  }
  ctx.fillStyle = colour;
  // Inspection marker drawn before the text so the text renders on top.
  if (plot.inspection) drawInspectionMarker(ctx, plot.inspection, primaryHeight, colour);
  ctx.textBaseline = 'middle';
  for (const run of plot.runs) {
    ctx.font = buildUIFont(run.height * scale, fontFamily);
    ctx.fillText(run.text, 0, run.y * scale);
  }
  ctx.restore();
}
