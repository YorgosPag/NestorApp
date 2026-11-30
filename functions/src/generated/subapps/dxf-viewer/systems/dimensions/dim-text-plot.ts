// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/subapps/dxf-viewer/systems/dimensions/dim-text-plot.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:614ca4451e482f375e597591675e19ffe695448c955d727ecc68d62b4065b90d

/**
 * ADR-362 · ADR-922 §3.14 — THE ONE «what text does this dimension draw, and where?» (world units).
 *
 * `dim-text-renderer` used to compose the label AND lay out its stacks in screen pixels while it
 * filled them. The layout is height-relative (every offset is a multiple of the primary height) so
 * it is now computed ONCE here in world units, in the text's LOCAL frame:
 *   - origin = the text anchor, x along the text, **y DOWN** (the canvas `fillText` frame after
 *     `translate(anchor)` · `rotate(−textRotation)` · `translate(0, tadOffset)`);
 *   - every run is centre-aligned, middle-baselined, its `height` is the FONT SIZE (em) — the canvas
 *     `buildUIFont(heightPx)` convention, which the server raster reproduces with glyph outlines.
 * The canvas multiplies by the view scale and fills; the server turns each run into glyph paths.
 *
 * Portable (projected into Cloud Functions, ADR-874): the core formatter, no store, no DOM.
 *
 * @module systems/dimensions/dim-text-plot
 */

import type { Point2D } from '../../rendering/types/point2d';
import type { DimStyle, DimInspectionMode } from '../../types/dimension';
import type { DimGeometry } from './dim-geometry-builder';
import type { ResolvedDimensionRender } from './dim-render-resolve';
import type { DisplayUnit } from '../../config/units';
import type { SceneUnits } from '../../utils/scene-units';
import { paperHeightToModel } from '../../utils/annotation-scale';
import {
  composeFullDimText,
  composePrimaryText,
  formatAlternateUnit,
  resolveDimensionText,
  RADIAL_DIAMETER_PREFIX,
  RADIAL_RADIUS_PREFIX,
  type FullDimText,
} from './dim-text-format-core';

/** What the text layout reads of a resolved dimension (the preview renderer has no `geoStyle`). */
export type DimTextSubject = Pick<ResolvedDimensionRender, 'entity' | 'style' | 'geometry'>;

/** One line of dimension text in the LOCAL frame (y down), centre / middle aligned. */
export interface DimTextRun {
  readonly text: string;
  readonly y: number;
  /** Font size (em) in world units. */
  readonly height: number;
}

/** ASME inspection frame request — its width needs a text measurement, so the painter builds it. */
export interface DimTextInspection {
  readonly label: string;
  readonly rateText: string;
}

export interface DimTextPlot {
  readonly anchor: Point2D;
  /** World rotation of the text, radians CCW (the canvas draws `−rotation` in its y-down frame). */
  readonly rotation: number;
  /** DIMTAD — LOCAL y-down offset applied after the rotation (negative = above the dim line). */
  readonly tadOffset: number;
  /** Primary font size (em), world units. */
  readonly primaryHeight: number;
  readonly runs: readonly DimTextRun[];
  /** DIMTFILL mask is measured on THIS string (the primary label); `null` = no mask. */
  readonly maskText: string | null;
  readonly inspection: DimTextInspection | null;
}

/**
 * Full text payload (primary + optional tolerance/limits) for non-angular dims. Radial dims get the
 * R/Ø prefix; tolerance/limits stacking for radial is out of scope (AutoCAD rarely uses it).
 */
export function buildFullDimText(
  geometry: DimGeometry,
  style: DimStyle,
  userText: string | undefined,
  displayUnit: DisplayUnit,
): FullDimText {
  if (userText === '') return { primary: '' };
  if (geometry.kind === 'radial') {
    const measured = composePrimaryText(geometry.measurementValue, style, userText, displayUnit);
    if (!measured) return { primary: '' };
    const prefixed = userText === undefined || userText === '<>'
      ? (geometry.isDiameter ? RADIAL_DIAMETER_PREFIX : RADIAL_RADIUS_PREFIX) + measured
      : measured;
    return { primary: prefixed };
  }
  return composeFullDimText(geometry.measurementValue, style, userText, displayUnit);
}

/** The string DIMATFIT measures (the primary label) — `null` when no primary text is drawn. */
export function dimPrimaryTextOf(r: DimTextSubject, displayUnit: DisplayUnit): string | null {
  const text = r.geometry.kind === 'angular'
    ? resolveDimensionText(r.geometry, r.style, r.entity.userText, displayUnit)
    : buildFullDimText(r.geometry, r.style, r.entity.userText, displayUnit).primary;
  return text ? text : null;
}

/** The DIMTXT font size (em) in world units — the ONE formula (paper mm × DIMSCALE → model). */
export function dimPrimaryTextHeight(style: DimStyle, sceneUnits: SceneUnits): number {
  return paperHeightToModel(style.dimtxt, style.dimscale, sceneUnits);
}

/**
 * DIMTAD vertical placement as a LOCAL y-down offset: `centered` → 0 (on the line); `below` → down
 * by ½ height + DIMGAP; every «above» family (`above`/`outside`/`jis`) → the same amount up.
 */
function dimtadOffset(style: DimStyle, primaryHeight: number, sceneUnits: SceneUnits): number {
  if (style.dimtad === 'centered') return 0;
  const magnitude = primaryHeight / 2 + paperHeightToModel(style.dimgap, style.dimscale, sceneUnits);
  return style.dimtad === 'below' ? magnitude : -magnitude;
}

function inspectionRateText(mode: DimInspectionMode, rate: number): string {
  if (mode === 'rate0') return '0%';
  if (mode === 'rate100') return '100%';
  return `${Math.round(rate)}%`;
}

/** Limits (no primary) — both lines at 0.75 × height, stacked around the anchor. */
function limitsRuns(upper: string, lower: string, h: number): { runs: DimTextRun[]; bottom: number } {
  const tol = h * 0.75;
  const half = tol + (tol * 0.1) / 2;
  return { runs: [{ text: upper, y: -half, height: tol }, { text: lower, y: half, height: tol }], bottom: tol + (tol * 0.1) / 2 + tol / 2 };
}

/** Primary with ± tolerance stacked above/below; DIMTOLJ aligns the primary to the stack. */
function toleranceRuns(primary: string, plus: string, minus: string, h: number, style: DimStyle): { runs: DimTextRun[]; bottom: number } {
  const tol = h * Math.max(style.dimtfac, 0.1);
  const gap = tol * 0.1;
  const stack = tol * 2 + gap;
  const primaryY = style.dimtolj === 'bottom' ? stack / 2 - h / 2 : style.dimtolj === 'top' ? -(stack / 2 - h / 2) : 0;
  return {
    runs: [
      { text: primary, y: primaryY, height: h },
      { text: plus, y: primaryY - h / 2 - gap / 2 - tol / 2, height: tol },
      { text: minus, y: primaryY + h / 2 + gap / 2 + tol / 2, height: tol },
    ],
    bottom: h / 2 + tol * 1.1,
  };
}

/** Linear / radial text block: limits | tolerance | primary, then the alternate unit below. */
function linearRuns(r: DimTextSubject, h: number, displayUnit: DisplayUnit): { runs: DimTextRun[]; primary: string } | null {
  const full = buildFullDimText(r.geometry, r.style, r.entity.userText, displayUnit);
  if (!full.primary && !full.limitsUpper) return null;
  let block: { runs: DimTextRun[]; bottom: number };
  if (full.limitsUpper !== undefined && full.limitsLower !== undefined) {
    block = limitsRuns(full.limitsUpper, full.limitsLower, h);
  } else if (full.tolerancePlus !== undefined && full.toleranceMinus !== undefined) {
    block = toleranceRuns(full.primary, full.tolerancePlus, full.toleranceMinus, h, r.style);
  } else {
    if (!full.primary) return null;
    block = { runs: [{ text: full.primary, y: 0, height: h }], bottom: h / 2 };
  }
  const alt = formatAlternateUnit(r.geometry.measurementValue, r.style);
  if (alt) {
    const altH = h * Math.max(r.style.dimtfac, 0.1);
    block.runs.push({ text: alt, y: block.bottom + h * 0.15 + altH / 2, height: altH });
  }
  return { runs: block.runs, primary: full.primary };
}

/** **The text of one resolved dimension**, laid out — `null` when it draws no text. */
export function dimTextPlotOf(
  r: DimTextSubject,
  anchor: Point2D,
  sceneUnits: SceneUnits,
  displayUnit: DisplayUnit,
): DimTextPlot | null {
  const h = dimPrimaryTextHeight(r.style, sceneUnits);
  const base = { anchor, rotation: r.geometry.textRotation, tadOffset: dimtadOffset(r.style, h, sceneUnits), primaryHeight: h };
  if (r.geometry.kind === 'angular') {
    const text = resolveDimensionText(r.geometry, r.style, r.entity.userText, displayUnit);
    if (!text) return null;
    return { ...base, runs: [{ text, y: 0, height: h }], maskText: text, inspection: null };
  }
  const laid = linearRuns(r, h, displayUnit);
  if (!laid) return null;
  const inspection = r.style.dimInspect !== 'off' && laid.primary
    ? { label: laid.primary, rateText: inspectionRateText(r.style.dimInspect, r.style.dimInspectRate) }
    : null;
  return { ...base, runs: laid.runs, maskText: laid.primary || null, inspection };
}

/** DIMTFILL mask rectangle half-sizes around the primary label (the canvas formula, unit-agnostic). */
export function dimTextMaskHalfSize(textWidth: number, primaryHeight: number, style: DimStyle): { halfW: number; halfH: number } {
  const pad = style.dimgap * primaryHeight * 0.15;
  return { halfW: textWidth / 2 + pad, halfH: primaryHeight / 2 + pad };
}

/** ASME inspection pill geometry (LOCAL frame, same unit as the widths/height passed in). */
export interface DimInspectionPill {
  readonly halfW: number;
  readonly halfH: number;
  readonly dividerX: number;
  readonly rateX: number;
  readonly rateHeight: number;
  readonly lineWidth: number;
}

export function dimInspectionPillOf(labelW: number, rateW: number, primaryHeight: number): DimInspectionPill {
  const hPad = primaryHeight * 0.4;
  return {
    halfW: labelW / 2 + hPad + rateW / 2 + hPad / 2,
    halfH: primaryHeight * 0.65,
    dividerX: labelW / 2 + hPad / 2,
    rateX: labelW / 2 + hPad / 2 + rateW / 2 + hPad / 4,
    rateHeight: primaryHeight * 0.75,
    lineWidth: primaryHeight * 0.06,
  };
}
