// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/subapps/dxf-viewer/systems/dimensions/dim-render-resolve.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:3e4fab20368c76dee59148fd21e30841418937b63e22fcbf3181c3ca3285d08c

/**
 * ADR-362 · ADR-922 §3.14 — dimension entity → resolved render inputs (PURE core).
 *
 * The one answer to «with which style, at which annotation scale, with which geometry is this
 * dimension drawn?». It was the body of `resolveDimensionRender` in the canvas support module,
 * which also reads the browser's drawing-scale store; the store read now happens in that thin
 * wrapper and is passed in here, so the server raster resolves a persisted dimension through the
 * SAME chain as the canvas (style resolution → effective DIMSCALE → readability clamp → paper-mm
 * offsets to world → `buildDimensionGeometry`).
 *
 * Portable (projected into Cloud Functions, ADR-874): no store, no DOM, no React.
 *
 * @module systems/dimensions/dim-render-resolve
 */

import type { DimensionEntity, DimStyle } from '../../types/dimension';
import { buildDimensionGeometry, type DimensionLookup, type DimGeometry } from './dim-geometry-builder';
import { resolveDimStyle, type DimStyleSource } from './dim-style-resolver';
import {
  clampDimscaleForReadability,
  paperHeightToModel,
  resolveEffectiveDimscale,
} from '../../utils/annotation-scale';
import type { SceneUnits } from '../../utils/scene-units';

export interface ResolvedDimensionRender {
  readonly entity: DimensionEntity;
  readonly style: DimStyle;
  /** Style with paper-mm geometry offsets pre-scaled to world units (used by
   *  break engine + geometry builder). Rendering fields (dimasz, dimtxt) are
   *  NOT scaled here — those renderers apply dimscale×unitFactor themselves. */
  readonly geoStyle: DimStyle;
  readonly geometry: DimGeometry;
}

/** What the resolution needs from its environment — the canvas reads it live, the server knows it. */
export interface DimRenderEnvironment {
  readonly styles: DimStyleSource;
  readonly sceneUnits: SceneUnits;
  /** The View-ribbon 1:N (`drawingScale` SSoT) — the fallback annotation scale. */
  readonly drawingScale: number;
  readonly lookup: DimensionLookup;
  /** Longest side of the scene (model units); `0` disables the readability clamp. */
  readonly sceneSpan: number;
}

/** Scale paper-mm geometry offset fields to world units for the geometry builder
 *  and break engine, via the annotation-scale SSoT (paper × dimscale ×
 *  mmToSceneUnits). `style.dimscale` is already the effective value. */
function scaleGeometryOffsets(style: DimStyle, sceneUnits: SceneUnits): DimStyle {
  const toModel = (paperMm: number) => paperHeightToModel(paperMm, style.dimscale, sceneUnits);
  return {
    ...style,
    dimexo: toModel(style.dimexo),
    dimexe: toModel(style.dimexe),
    dimdli: toModel(style.dimdli),
    dimcen: toModel(style.dimcen),
    breakGap: toModel(style.breakGap),
  };
}

/**
 * Resolve dimension → { style, geoStyle, geometry } with the effective annotation scale healed
 * ONCE (imported DIMSCALE>1 wins, else `drawingScale`), then clamped so a wildly-mismatched
 * imported DIMSCALE can't blow the text past ~2% of the drawing extent. Returns `null` for
 * malformed geometry (swallowed so one broken dim can't crash a whole scene render).
 */
export function resolveDimensionRenderIn(
  dim: DimensionEntity,
  env: DimRenderEnvironment,
): ResolvedDimensionRender | null {
  const rawStyle = resolveDimStyle(dim, env.styles);
  const effective = resolveEffectiveDimscale(rawStyle.dimscale, env.drawingScale, rawStyle.dimscaleExplicit);
  const style: DimStyle = {
    ...rawStyle,
    dimscale: clampDimscaleForReadability(effective, rawStyle.dimtxt, env.sceneUnits, env.sceneSpan),
  };
  const geoStyle = scaleGeometryOffsets(style, env.sceneUnits);
  let geometry: DimGeometry;
  try {
    geometry = buildDimensionGeometry(dim, geoStyle, env.lookup);
  } catch {
    return null;
  }
  return { entity: dim, style, geoStyle, geometry };
}
