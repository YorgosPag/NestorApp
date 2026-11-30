// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/services/dxf-raster/server-paper-pen.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:8086281a566aa2a9dd28e6e8eec61d17c30cbacbac38a99a29c8fa1b535cc58a

/**
 * ADR-922 §3.15 B0 — the PAPER device of the server raster: how a piece's device-independent pen
 * (`InkPen`: paper ISO mm · raw colour · role) becomes ink and px in the SVG.
 *
 * Same rules as the canvas print pass, from the same SSoTs — never a second palette:
 *   - colour → `plotPaint` under ONE plot policy (`colour`: the designer's colours survive, ACI 7 /
 *     near-white / neutral → black ink; a translucent body tint stays a tint — its opacity is returned
 *     APART, never folded into a `#hex` the policy cannot read) — ADR-454 · ADR-909;
 *   - width  → paper mm at the drawing scale 1:N, in world units (`mmToSceneUnits`), at the raster's
 *     px-per-world-unit — AutoCAD «scale lineweights» / Revit print-at-zoom: the picture is the sheet,
 *     zoomed; the pen hierarchy (cut ≫ projection ≫ hatch) survives any size. Never below the hairline,
 *     so a thin pen on a small thumbnail still leaves a line.
 *
 * Projected into Cloud Functions (ADR-874 · CHECK 3.93) — relative imports of projected modules only.
 *
 * @module services/dxf-raster/server-paper-pen
 */

import { plotPaint, type PlotColorRole, type PlottedPaint, type PrintColorPolicy } from '../../subapps/dxf-viewer/config/print-color-policy';
import { mmToSceneUnits, type SceneUnits } from '../../subapps/dxf-viewer/utils/scene-units';

/** The ONE plot policy of the server raster (colour CTB, white-safe — the thumbnail's `inkOnPaper` rule). */
export const SERVER_RASTER_PLOT_POLICY: Readonly<PrintColorPolicy> = { style: 'colour', dpi: 96 };

export interface PaperPen {
  /** RAW CSS colour (`#hex` · `rgba()`) → paper colour + opacity — the canvas print pass's own rule. */
  readonly plotPaint: (raw: string | null, role: PlotColorRole) => PlottedPaint;
  readonly paperWidthPx: (mm: number) => number;
}

/**
 * The paper pen of one raster.
 *
 * @param scale        raster px per world unit (the serializer's fit scale)
 * @param sceneUnits   world units of the scene
 * @param drawingScale the drawing scale denominator N of 1:N (paper mm × N = model mm)
 * @param hairlinePx   the raster's minimum stroke width
 */
export function paperPenOf(scale: number, sceneUnits: SceneUnits, drawingScale: number, hairlinePx: number): PaperPen {
  const worldPerPaperMm = drawingScale * mmToSceneUnits(sceneUnits);
  return {
    plotPaint: (raw, role) => plotPaint(raw, SERVER_RASTER_PLOT_POLICY, role),
    paperWidthPx: (mm) => Math.max(hairlinePx, mm * worldPerPaperMm * scale),
  };
}
