/**
 * ADR-362 Phase A3 — Dimension text formatter (canvas binding of the pure core).
 *
 * The formatting ITSELF lives in `dim-text-format-core.ts` (ADR-922 §3.14 — shared with the server
 * raster, which cannot read the browser's display-unit store). This module keeps the historical
 * API for every in-app caller: the length-formatting functions default their display unit to the
 * live status-bar selection (`displayUnitState`, ADR-462), exactly as before the split. Tests and
 * the server pass the unit explicitly.
 *
 * Only the five functions that transitively format a LENGTH are wrapped; everything else is the
 * core's own export, re-exported unchanged.
 */

import type { DimStyle } from '../../types/dimension';
import type { DimGeometry } from './dim-geometry-builder';
import type { DisplayUnit } from '../../config/units';
import { displayUnitState } from '../../config/display-unit-state';
import {
  composeFullDimText as composeFullDimTextCore,
  composePrimaryText as composePrimaryTextCore,
  formatLimitsText as formatLimitsTextCore,
  formatLinearMeasurement as formatLinearMeasurementCore,
  resolveDimensionText as resolveDimensionTextCore,
  type FullDimText,
} from './dim-text-format-core';

export {
  formatAngularMeasurement,
  formatAlternateUnit,
  formatToleranceText,
  RADIAL_DIAMETER_PREFIX,
  RADIAL_RADIUS_PREFIX,
  type FullDimText,
} from './dim-text-format-core';

/** Linear measurement (canonical mm) in the given — by default the live — display unit. */
export function formatLinearMeasurement(
  valueMm: number,
  style: DimStyle,
  displayUnit: DisplayUnit = displayUnitState.getUnit(),
): string {
  return formatLinearMeasurementCore(valueMm, style, displayUnit);
}

/** Limits text (DIMLIM) in the given — by default the live — display unit. */
export function formatLimitsText(
  measurementMm: number,
  style: DimStyle,
  displayUnit: DisplayUnit = displayUnitState.getUnit(),
): { upper: string; lower: string } | null {
  return formatLimitsTextCore(measurementMm, style, displayUnit);
}

/** Primary text honouring the `userText` token semantics (see the core). */
export function composePrimaryText(
  valueMm: number,
  style: DimStyle,
  userText?: string,
  displayUnit: DisplayUnit = displayUnitState.getUnit(),
): string {
  return composePrimaryTextCore(valueMm, style, userText, displayUnit);
}

/** Geometry → primary label (the SSoT of «what number does this dimension say?»). */
export function resolveDimensionText(
  geometry: DimGeometry,
  style: DimStyle,
  userText?: string,
  displayUnit: DisplayUnit = displayUnitState.getUnit(),
): string {
  return resolveDimensionTextCore(geometry, style, userText, displayUnit);
}

/** Primary + optional tolerance / limits text. */
export function composeFullDimText(
  valueMm: number,
  style: DimStyle,
  userText?: string,
  displayUnit: DisplayUnit = displayUnitState.getUnit(),
): FullDimText {
  return composeFullDimTextCore(valueMm, style, userText, displayUnit);
}
