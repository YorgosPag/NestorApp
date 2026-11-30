// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/subapps/dxf-viewer/bim/text/text-lines.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:23900cd6a0d050c71178c17a6f8f708b117354d6951e5c2ec1ce0e3c42a95a10

/**
 * ADR-557 (multi-line) — THE single source for splitting a TEXT/MTEXT flat string into
 * visual lines and for the per-line vertical stacking metrics. Consumed by ALL text paths
 * so they stay in parity (Giorgio 2026-07-07: Enter → πραγματική αλλαγή γραμμής, όχι «tofu»):
 *   - `rendering/entities/TextRenderer.ts` — paints each line at its own y-offset.
 *   - `bim/text/text-box.ts` — box height = Σ γραμμών, width = max γραμμής (drives grips /
 *     hover / hitTest / 3D anchor / culling / resize via the box SSoT).
 *   - `bim-3d/converters/dxf-text-3d.ts` — stacks the lines in the CanvasTexture.
 *
 * WHY a shared module: the flat `text` carries `\n` between paragraphs (`extractFlatText`
 * joins them), but every downstream consumer fed the WHOLE `\n`-joined string to the glyph
 * shaper — which has no glyph for `\n` → a notdef «□» box, and all paragraphs collapsed onto
 * one baseline. Splitting + stacking must happen with ONE convention everywhere, else the
 * drawn glyphs, the grip box and the 3D mesh diverge (the ADR-557 parity contract).
 *
 * Line spacing reuses the existing SSoT constant `CHARACTER_METRICS.LINE_HEIGHT_RATIO`
 * (= 1.2, «for multi-line text spacing») × the node's `lineSpacing.factor` (default 1.0) —
 * NO new magic number. The line advance (baseline→baseline) is `lineSpacingRatio × height`.
 *
 * Import-time pure: zero React / DOM / THREE / Firestore deps.
 *
 * @module bim/text/text-lines
 */

import type { DxfTextShape } from '../../canvas-v2/dxf-canvas/dxf-text-shape';
import { CHARACTER_METRICS } from '../../config/text-rendering-config';

/** The attachment ROW (vertical anchor of `position` on the text block). */
export type TextRow = 'T' | 'M' | 'B';

/**
 * ADR-635 Φ C.26 — vertical anchor → the block row that distributes a MULTI-line block's extra
 * height. `'alphabetic'` (DXF baseline) belongs with `'bottom'`: `position` is on the LAST
 * line's baseline, so extra lines grow UPWARD.
 *
 * ⚠️ This is a strictly COARSER question than the anchor itself — it only decides which way a
 * block grows, never where the baseline of a line sits (that is `baselineOffsetFromAnchor`).
 * Both the renderer and the box map through here, so a new anchor value cannot silently fall
 * into the `'T'` default in one of them and `'B'` in the other — which is exactly what a
 * hand-written `=== 'bottom' ? 'B' : 'T'` ternary did in BOTH places before.
 */
export function verticalAnchorToRow(anchor: CanvasTextBaseline | undefined): TextRow {
  if (anchor === 'middle') return 'M';
  return anchor === 'bottom' || anchor === 'alphabetic' ? 'B' : 'T';
}

/**
 * Split a flat text string into its visual lines. Handles all newline conventions
 * (`\r\n`, `\r`, `\n`). ALWAYS returns ≥ 1 element (an empty/absent string → `['']`)
 * so consumers can rely on `lines.length` as the line count without a guard.
 */
export function splitTextLines(text: string | undefined | null): string[] {
  if (!text) return [''];
  const lines = text.split(/\r\n|\r|\n/);
  return lines.length > 0 ? lines : [''];
}

/** Number of visual lines in a flat text string (≥ 1). */
export function textLineCount(text: string | undefined | null): number {
  return splitTextLines(text).length;
}

/**
 * Line-spacing FACTOR (default 1.0). ADR-557: read the FLAT `lineSpacing.factor` the
 * scene→DxfText / EntityModel converters carry (the render + grip box paths see this),
 * falling back to the nested `textNode.lineSpacing.factor` for callers that pass a raw
 * scene entity. Either shape → same factor, so render ≡ box ≡ 3D.
 */
function lineSpacingFactorOf(text: DxfTextShape): number {
  const flat = (text as { lineSpacing?: { factor?: number } }).lineSpacing?.factor;
  const nested = (text as { textNode?: { lineSpacing?: { factor?: number } } })
    .textNode?.lineSpacing?.factor;
  const factor = flat ?? nested;
  return typeof factor === 'number' && factor > 0 ? factor : 1;
}

/**
 * Baseline-to-baseline line advance ÷ em height (size-independent). Reuses the centralized
 * `LINE_HEIGHT_RATIO` (1.2) × the node's line-spacing factor. Multiply by the text height
 * (world) or the screen height (px) to get the per-line step.
 */
export function resolveLineSpacingRatio(text: DxfTextShape): number {
  return CHARACTER_METRICS.LINE_HEIGHT_RATIO * lineSpacingFactorOf(text);
}

/** How the extra block height (beyond one line) is distributed relative to `position`, per row. */
export interface MultilineExtents {
  /** Em-ratio the block extends ABOVE the single-line top (raises the box top). */
  readonly topAdd: number;
  /** Em-ratio the block extends BELOW the single-line bottom (lowers the box bottom). */
  readonly bottomAdd: number;
}

/**
 * The extra vertical extent of a multi-line block, split by attachment row so `position`
 * stays the true anchor (AutoCAD / Revit): a T-anchored block grows DOWNWARD, a B-anchored
 * block grows UPWARD, an M-anchored block grows symmetrically. `extra = (lineCount − 1) ×
 * lineSpacingRatio` (em). Single line → both zero (the pre-multi-line box, zero regression).
 *
 * The renderer's first-line offset is `−topAdd × height` (screen y-down): the same rule that
 * places the box top places the first painted line, so render ≡ box for every attachment.
 */
export function resolveMultilineExtents(
  row: TextRow, lineCount: number, lineSpacingRatio: number,
): MultilineExtents {
  return resolveMultilineExtentsFromExtra(row, Math.max(0, lineCount - 1) * lineSpacingRatio);
}

/**
 * Ίδια κατανομή, αλλά με το **έτοιμο άθροισμα** των διάστιχων (em) αντί για `πλήθος × σταθερό`.
 *
 * ADR-635 Φ C.21 (Δ): με `\ps` ανά παράγραφο το βήμα δεν είναι σταθερό μέσα σε ένα MTEXT, οπότε
 * το γινόμενο `(πλήθος − 1) × ratio` δίνει λάθος ύψος μπλοκ. Ο υπολογισμός του αθροίσματος ζει
 * στη διάταξη (`totalExtraLineRatio`) — αυτή ξέρει το διάστιχο κάθε γραμμής.
 */
export function resolveMultilineExtentsFromExtra(row: TextRow, extra: number): MultilineExtents {
  if (extra <= 0) return { topAdd: 0, bottomAdd: 0 };
  if (row === 'B') return { topAdd: extra, bottomAdd: 0 };
  if (row === 'M') return { topAdd: extra / 2, bottomAdd: extra / 2 };
  return { topAdd: 0, bottomAdd: extra }; // 'T' (renderer default baseline)
}
