/**
 * ADR-922 §3.15 B0 — **THE ONE pen decision of a BIM render pass**, device-independent.
 *
 * Answers «which pen (ISO mm on paper), which line pattern, which RAW colour does this
 * category / subcategory / cut state get?» from EXPLICIT inputs only — the pen table is a
 * parameter, never a module global; there is no print policy, no screen DPI, no live-stroke
 * floor. Turning that answer into device ink is the DEVICE's job:
 *   - canvas / print pass → `resolveSubcategoryStyle` (bim-line-weight-resolver): mm → px at the
 *     screen or print DPI, the render's width floor, the print colour policy;
 *   - server raster (thumbnail · publish PNG) → the plan-plot kernel, with the company pen table
 *     and the level's saved view settings (Revit prints a view with ITS V/G and line weights).
 *
 * Before this the decision lived inside `resolveSubcategoryStyle`, fused with three globals
 * (`_activePenTable`, the print policy singleton, `liveStrokeWidthPx`) — unreachable from the
 * server, so a second painter would have been the only way to draw a wall there.
 *
 * Industry-faithful priority stack (Revit V/G + ArchiCAD Graphic Override + AutoCAD Layer Override)
 * — highest priority first:
 *
 *   1. cutState === 'hidden'                                        → hidden
 *   2. parent.visible === false  (C.4 category V/G visibility)      → hidden
 *   3. elementOverride.visible === false  (C.5 per-element)         → hidden
 *   4. elementOverride  (C.5 per-element user-set in view)          → pen/color/pattern wins
 *   5. **Sub Object Style default** (ADR-377 hardcoded subcategory) → when sub field is defined
 *   6. **V/G category override (C.4)** — user-explicit in `objectStyles[cat]` → wins over Layer
 *   7. **Layer override (C.6)** — `layerOverride.lineweightMm/.color` (LayerStore)
 *   8. DEFAULT_OBJECT_STYLES global (parent fallback)
 *
 * **Why V/G beats Layer (industry parity, 2026-05-26 v2.8 fix)**: Revit's "Override Graphics in View"
 * is the canonical "make this category look like X in THIS view" knob. It overrides Material/Layer
 * colors but NOT Object Style subcategory defaults (which encode structural intent like
 * `walkline` = dashed, `hidden-lines` = dashed — these are not user-V/G entries).
 *
 * **Beyond cutState special case**: Revit Line Styles always uses the finest pen (BEYOND_PEN) for
 * geometry below the view range — V/G category pen and Layer mm bypass are skipped.
 *
 * **User-set detection**: `ctx.objectStyles?.[ctx.category]` is the RAW user input (no merge with
 * DEFAULT_OBJECT_STYLES), so `field !== undefined` distinguishes user-explicit values from globals.
 *
 * Projectable into Cloud Functions (ADR-874 · CHECK 3.93): relative imports of leaf modules only.
 *
 * @module subapps/dxf-viewer/config/bim-subcategory-pen
 * @see docs/centralized-systems/reference/adrs/ADR-922-dxf-raster-thumbnail.md §3.15
 */

import { SCALE_COLUMNS, type PenIndex } from './bim-pen-table';
import type { EffectivePenTable } from './bim-pen-table-types';
import {
  DEFAULT_OBJECT_STYLES, type BimCategory, type ObjectStyle, type BimElementStyleOverride, type SubcategoryStyle,
} from './bim-object-styles';
import type { CutState } from './bim-view-range';
import type { ConcreteLineweightMm } from './lineweight-iso-catalog';
import type { LinePatternKey } from './bim-line-patterns';

/** Map a numeric view scale denominator (e.g., 100 for 1:100) to nearest SCALE_COLUMN index. */
export function closestScaleColumn(scaleDenominator: number): number {
  const numerics = SCALE_COLUMNS.map(s => parseInt(s.split(':')[1], 10));
  let bestIdx = 0;
  let bestDiff = Math.abs(numerics[0] - scaleDenominator);
  for (let i = 1; i < numerics.length; i++) {
    const diff = Math.abs(numerics[i] - scaleDenominator);
    if (diff < bestDiff) { bestDiff = diff; bestIdx = i; }
  }
  return bestIdx;
}

export interface LineWeightContext {
  category: BimCategory;
  cutState: CutState;
  /** Print scale denominator, e.g. 100 for 1:100 (default 100). */
  scaleDenominator: number;
  /** Screen DPI (default 96) — read by the DEVICE (`resolveSubcategoryStyle`), never by the pen decision. */
  dpi?: number;
  /**
   * ADR-375 Phase B.2: per-view ObjectStyles overrides.
   * When present, merged with DEFAULT_OBJECT_STYLES (override wins).
   */
  objectStyles?: Partial<Record<BimCategory, ObjectStyle>>;
}

/** ADR-375 Phase C.6 — Layer-driven lineweight/color override. */
export interface BimLayerOverride {
  /** Concrete ISO mm value from SceneLayer.lineweight. undefined = no override. */
  lineweightMm?: ConcreteLineweightMm;
  /** Layer color hex or null. undefined = no override. */
  color?: string | null;
}

export interface SubcategoryResolutionContext extends LineWeightContext {
  /** Subcategory key for this render pass (e.g., 'treads', 'common-edges'). */
  subcategoryKey?: string;
  /** Per-element style override (ADR-375 C.5). Highest priority after hidden/category-visible. */
  elementOverride?: BimElementStyleOverride;
  /** Per-layer lineweight/color override (ADR-375 C.6). */
  layerOverride?: BimLayerOverride;
}

/** The device-independent pen of one render pass. */
export type SubcategoryPen =
  | { readonly hidden: true }
  | {
      readonly hidden: false;
      /** Paper line weight, ISO mm. */
      readonly lineweightMm: ConcreteLineweightMm;
      readonly linePattern: LinePatternKey;
      /** RAW colour (pre plot policy / pre canvas adaptation); `null` = the device's neutral ink. */
      readonly color: string | null;
    };

/** <Beyond> uses the finest pen (Pen #3) per Revit Line Styles default. */
const BEYOND_PEN: PenIndex = 3;

const HIDDEN: SubcategoryPen = { hidden: true };

interface ResolvedFields {
  readonly parent: ObjectStyle;
  readonly sub: SubcategoryStyle | undefined;
}

/** Steps 1–3 — `null` when the pass is hidden, else the merged parent + subcategory row. */
function visibleRows(ctx: SubcategoryResolutionContext): ResolvedFields | null {
  if (ctx.cutState === 'hidden') return null;
  const styles = ctx.objectStyles ? { ...DEFAULT_OBJECT_STYLES, ...ctx.objectStyles } : DEFAULT_OBJECT_STYLES;
  const parent = styles[ctx.category];
  if (parent.visible === false) return null;
  if (ctx.elementOverride?.visible === false) return null;
  const sub = ctx.subcategoryKey ? parent.subcategories?.[ctx.subcategoryKey] : undefined;
  return { parent, sub };
}

/** Color priority: elem > sub Object Style > V/G user > Layer > parent DEFAULT > null. */
function resolveColor(ctx: SubcategoryResolutionContext, rows: ResolvedFields): string | null {
  const cut = ctx.cutState === 'cut';
  const user = ctx.objectStyles?.[ctx.category];
  if (ctx.elementOverride?.color !== undefined) return ctx.elementOverride.color;
  const subColor = rows.sub ? (cut ? rows.sub.cutColor : rows.sub.projectionColor) : undefined;
  if (subColor !== undefined) return subColor;
  const userColor = cut ? user?.cutColor : user?.projectionColor;
  if (userColor !== undefined) return userColor;
  if (ctx.layerOverride?.color !== undefined) return ctx.layerOverride.color;
  return (cut ? rows.parent.cutColor : rows.parent.projectionColor) ?? null;
}

/** Pattern priority: elem > sub Object Style > V/G user > parent DEFAULT > 'solid'. */
function resolvePattern(ctx: SubcategoryResolutionContext, rows: ResolvedFields): LinePatternKey {
  const cut = ctx.cutState === 'cut';
  const user = ctx.objectStyles?.[ctx.category];
  return ctx.elementOverride?.linePattern
    ?? rows.sub?.linePattern
    ?? (cut ? user?.cutPattern : user?.projectionPattern)
    ?? (cut ? rows.parent.cutPattern : rows.parent.projectionPattern)
    ?? 'solid';
}

/** Line width priority: elem pen > sub Object Style pen > V/G user pen > Layer mm > parent DEFAULT. */
function resolveLineweightMm(
  ctx: SubcategoryResolutionContext,
  rows: ResolvedFields,
  penTable: EffectivePenTable,
): ConcreteLineweightMm {
  const col = closestScaleColumn(ctx.scaleDenominator);
  const pen = (i: PenIndex): ConcreteLineweightMm => penTable[i - 1][col];
  const cut = ctx.cutState === 'cut';
  const beyond = ctx.cutState === 'beyond';
  // 1. Element pen override (C.5).
  const elemPen = ctx.elementOverride ? (cut ? ctx.elementOverride.cutPen : ctx.elementOverride.projectionPen) : undefined;
  if (elemPen !== undefined) return pen(elemPen);
  // 2. Subcategory Object Style pen ('beyond' bypasses it — BEYOND_PEN convention).
  const subPen = cut ? rows.sub?.cutPen : ctx.cutState === 'projection' ? rows.sub?.projectionPen : undefined;
  if (!beyond && subPen !== undefined) return pen(subPen);
  // 3. V/G category user pen (C.4 — wins over Layer per Revit V/G semantics).
  const user = ctx.objectStyles?.[ctx.category];
  const userPen = cut ? user?.cutPen : user?.projectionPen;
  if (!beyond && userPen !== undefined) return pen(userPen);
  // 4. Layer concrete mm (C.6 — bypasses pen table, wins over DEFAULT).
  if (!beyond && ctx.layerOverride?.lineweightMm !== undefined) return ctx.layerOverride.lineweightMm;
  // 5. Parent DEFAULT pen (merged DEFAULT_OBJECT_STYLES + user V/G overlay).
  return pen(cut ? rows.parent.cutPen : ctx.cutState === 'projection' ? rows.parent.projectionPen : BEYOND_PEN);
}

/**
 * **The pen of one BIM render pass** — category / subcategory / cut state / overrides → ISO mm,
 * line pattern and RAW colour, against an EXPLICIT pen table (company overrides or `PEN_TABLE_MM`).
 */
export function resolveSubcategoryPen(
  ctx: SubcategoryResolutionContext,
  penTable: EffectivePenTable,
): SubcategoryPen {
  const rows = visibleRows(ctx);
  if (rows === null) return HIDDEN;
  return {
    hidden: false,
    lineweightMm: resolveLineweightMm(ctx, rows, penTable),
    linePattern: resolvePattern(ctx, rows),
    color: resolveColor(ctx, rows),
  };
}
