// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/subapps/dxf-viewer/bim/utils/bim-body-tint.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:9df844c33563abf1b7510838366923e599c69b3ede7a6efcf694981267aad720

/**
 * @module bim-body-tint
 * @description ADR-922 §3.15 B0 — **what colour is this BIM body?** The device-independent answer: the RAW
 * translucent tint (`rgba`) of a member's poché, before any device decides how to show it.
 *
 * Same split as the pen (`bim-subcategory-pen` ↔ `bim-line-weight-resolver`): the *view* decides the tint
 * (V/G category colour ⇒ the renderer's palette fallback ⇒ armed-transform orange); the *device* adapts it —
 * the live canvas boosts it against its dark background (`adaptFillTintForCanvas`, ADR-509), paper passes it
 * through the plot policy (`plotPaint`, ADR-454 · ADR-909). Revit keeps the same seam: View/Graphics owns the
 * pattern colour, the print setup owns how it lands on the sheet.
 *
 * Pure (no stores, no theme, no DOM) — projected into Cloud Functions with the server raster (ADR-874 ·
 * CHECK 3.93): relative imports of projected modules only.
 *
 * @see ./bim-body-fill.ts — the canvas device on top of this (`resolveBimBodyFill`)
 * @see ./bim-vg-fill-tint.ts — V/G category colour → rgba tint (ADR-375)
 */
import type { BimCategory, ObjectStyle } from '../../config/bim-object-styles';
import type { CutState } from '../../config/bim-view-range';
import { resolveVgFillTint } from './bim-vg-fill-tint';

/**
 * Translucent ORANGE poché for an armed-selected BIM body (GRIP_ARMED_COLOR #FF6A00 @ 45%).
 * Giorgio 2026-07-21 — a transform tool (Move/Copy/Rotate/Mirror) is armed with a selection
 * before the base point is picked, so the selected BIM members read ORANGE just like the DXF
 * entities do (which get it via PhaseManager). Kept translucent so geometry stays legible.
 */
export const BIM_ARMED_BODY_FILL = 'rgba(255, 106, 0, 0.45)';

/**
 * The RAW body tint of a BIM member: armed-transform orange ⇒ the V/G category tint (when the user set one)
 * ⇒ the renderer's own palette `fallbackFill`. No device adaptation — the caller's device applies it.
 *
 * @param fallbackFill the renderer's own per-kind/per-category translucent rgba
 *   (e.g. `KIND_FILL[kind]` / `WALL_CATEGORY_FILL[cat]`), used when no V/G color.
 */
export function resolveBimBodyTint(
  category: BimCategory,
  cutState: CutState,
  objectStyles: Partial<Record<BimCategory, ObjectStyle>> | undefined,
  fallbackFill: string,
  armedHighlight?: boolean,
): string {
  // Armed-transform selection wins over the V/G tint + palette — the whole body reads ORANGE (Giorgio 2026-07-21).
  if (armedHighlight) return BIM_ARMED_BODY_FILL;
  return resolveVgFillTint(category, cutState, objectStyles) ?? fallbackFill;
}
