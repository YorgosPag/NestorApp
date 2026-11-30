/**
 * ADR-375 — BIM Line Weight Resolver (the canvas / print DEVICE)
 * ADR-377 — Subcategory style resolution extension
 * ADR-922 §3.15 B0 — the pen DECISION moved to the pure `bim-subcategory-pen` kernel
 *
 * Pipeline: category + cutState + scale → pen (ISO mm · pattern · raw colour, `resolveSubcategoryPen`)
 *           → THIS device: mm → px at the screen or print DPI, the render's width floor, the print colour policy.
 *
 * The pen decision takes the pen table as a PARAMETER; this module owns the app's ACTIVE table
 * (`setPenTableSource`, company overrides loaded by `bim-pen-table-store`) and hands it in. The server
 * raster asks the same kernel with the company table it reads itself — one decision, two devices.
 *
 * Uses lineweightToPx from ADR-358 SSoT (no mm→px duplication).
 */
import { PEN_TABLE_MM } from './bim-pen-table';
import type { EffectivePenTable } from './bim-pen-table-types';
import type { BimCategory, ObjectStyle } from './bim-object-styles';
import { lineweightToPx } from './lineweight-iso-catalog';
import type { LinePatternKey } from './bim-line-patterns';
import {
  resolveSubcategoryPen,
  type LineWeightContext,
  type SubcategoryResolutionContext,
} from './bim-subcategory-pen';
// ADR-454 — Print Plot Style: print-DPI lineweights + white-safe colour remap.
// Singleton is null during interactive render (single boolean branch, zero hot-path cost).
import { getPrintColorPolicy, applyPlotColor } from './print-color-policy';
import { liveStrokeWidthPx } from './adaptive-entity-color';

// ADR-922 §3.15 B0 — the types + scale column live with the pen decision; every consumer keeps importing them here.
export {
  closestScaleColumn,
  type LineWeightContext,
  type BimLayerOverride,
  type SubcategoryResolutionContext,
} from './bim-subcategory-pen';

export interface ResolvedSubcategoryStyle {
  /** Pixel line width (post-conversion mm → px). */
  lineWidthPx: number;
  /** Line pattern key (defaults to 'solid'). */
  linePattern: LinePatternKey;
  /** Color hex or null (null = use canvas token). */
  color: string | null;
}

/**
 * Resolve whether a BIM category is visible in the current per-view override.
 *
 * ADR-375 Phase C.4: per-view visibility toggle.
 * Returns false only when the override explicitly sets `visible: false`.
 */
export function resolveIsCategoryVisible(
  category: BimCategory,
  objectStyles?: Partial<Record<BimCategory, ObjectStyle>>,
): boolean {
  if (!objectStyles) return true;
  return objectStyles[category]?.visible !== false;
}

/**
 * Active pen table — defaults to PEN_TABLE_MM.
 * Replaced at runtime by `setPenTableSource` when the pen table store loads
 * per-company overrides (ADR-375 Phase C.1). No renderer changes needed.
 */
let _activePenTable: EffectivePenTable = PEN_TABLE_MM;

/** Called by bim-pen-table-store whenever overrides are loaded or updated. */
export function setPenTableSource(table: EffectivePenTable): void {
  _activePenTable = table;
}

/** ADR-922 §3.15 B0 — the app's active pen table, for callers of the pure pen / plan-plot kernels. */
export function getActivePenTable(): EffectivePenTable {
  return _activePenTable;
}

const HIDDEN_STYLE: ResolvedSubcategoryStyle = { lineWidthPx: 0, linePattern: 'solid', color: null };

/**
 * Resolve full subcategory style for a BIM render pass on THIS device (canvas or offscreen print).
 * The priority stack (element > subcategory > V/G > layer > default) is `resolveSubcategoryPen`'s.
 */
export function resolveSubcategoryStyle(
  ctx: SubcategoryResolutionContext,
): ResolvedSubcategoryStyle {
  const pen = resolveSubcategoryPen(ctx, _activePenTable);
  if (pen.hidden) return { ...HIDDEN_STYLE };
  // ADR-454 — active only during offscreen print render (null otherwise). When
  // active: ISO mm → px at the real print DPI and white-safe colour remap.
  const printPolicy = getPrintColorPolicy();
  const effectiveDpi = printPolicy ? printPolicy.dpi : (ctx.dpi ?? 96);
  // ADR-909 Γ2.5 (Η3) — το δάπεδο πάχους της απόδοσης μπαίνει ΕΔΩ, στη ρίζα, όχι σε κάθε ζωγράφο: print pass ⇒
  // ποτέ κάτω από `PrintColorPolicy.minLineWidthPx`· οθόνη ⇒ αυτούσιο. Ο κανόνας είναι του `liveStrokeWidthPx`.
  const lineWidthPx = liveStrokeWidthPx(lineweightToPx(pen.lineweightMm, effectiveDpi));
  // ADR-454 — white-safe print colour: null (canvas token) / near-white → black ink.
  const color = printPolicy ? applyPlotColor(pen.color, null, printPolicy) : pen.color;
  return { lineWidthPx, linePattern: pen.linePattern, color };
}

/** Resolve line weight in pixels. Backward-compatible wrapper around resolveSubcategoryStyle. */
export function resolveLineWeightPx(ctx: LineWeightContext): number {
  return resolveSubcategoryStyle(ctx).lineWidthPx;
}
