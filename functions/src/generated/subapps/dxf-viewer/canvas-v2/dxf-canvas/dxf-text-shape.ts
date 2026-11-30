// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/subapps/dxf-viewer/canvas-v2/dxf-canvas/dxf-text-shape.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:ea730c9e1bed62e77781646c89215478d7788d9a8e1e55f0eee988138a2ad630

/**
 * ADR-922 §5.1 — Το σχήμα του επίπεδου κειμένου που τρώει ο renderer, σε ΦΥΛΛΟ.
 *
 * Το `DxfText` ζει στο `dxf-types.ts`, που εισάγει (ως τύπους) **κάθε** οντότητα BIM — 814 αρχεία
 * κλείσιμο τύπων. Ο πυρήνας «κείμενο → περιγράμματα» (`text-engine/outline/text-outlines.ts`),
 * που τρέχει και στα Cloud Functions για τη μικρογραφία (ADR-874, CHECK 3.93), διαβάζει μόνο τα
 * πεδία **του κειμένου**. Γι' αυτό τα πεδία δηλώνονται ΕΔΩ, μία φορά, και το `DxfText` τα
 * **κληρονομεί** (`extends DxfEntity, DxfTextShape`) — καμία δεύτερη δήλωση, κανένα αντίγραφο.
 *
 * ⚠️ Οι υποχρεωτικές βάσεις του `DxfEntity` είναι **μόνο** `id` · `type` · `visible`, και τις
 * έχει και το σχήμα: ένα `DxfTextShape` ανατίθεται σε `DxfText` χωρίς μετατροπή.
 *
 * @module canvas-v2/dxf-canvas/dxf-text-shape
 * @see canvas-v2/dxf-canvas/dxf-types.ts — `DxfText` (το πλήρες entity του καμβά)
 */

import type { Point2D } from '../../rendering/types/point2d';
import type { LineSpacingMode, DxfTextNode, TextVerticalAnchor } from '../../text-engine/types/text-ast.types';

/**
 * ADR-344 Phase 6.E — Rich-text style derived from the first run of textNode.
 * Carries only what Canvas2D can render: font family, weight, italic, per-run color.
 */
export interface DxfTextStyle {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  overline?: boolean;
  strikethrough?: boolean;
  fontFamily?: string;
  /** Per-run color override (overrides entity.color when set). */
  runColor?: string;
  /** Derived from textNode.attachment horizontal component (L/C/R). */
  textAlign?: 'left' | 'center' | 'right';
  /**
   * Vertical anchor of `position` on the glyphs, derived by `resolveVerticalAnchor`.
   * ADR-635 Φ C.26: `'alphabetic'` (DXF TEXT group 73 = 0) is a FOURTH state beyond the
   * attachment grid's T/M/B rows — the anchor IS the baseline, offset zero.
   */
  textBaseline?: TextVerticalAnchor;
  /**
   * ADR-557 — AutoCAD TEXT oblique angle (degrees, +CW forward slant). Rendered as a
   * horizontal shear around the anchor by `TextRenderer` (`ctx.transform(1,0,-tan(θ),1,0,0)`);
   * independent of `italic` (which swaps to the italic font face). Default 0 (upright).
   */
  obliqueAngle?: number;
  /**
   * AutoCAD MTEXT `\T` character tracking — inter-glyph spacing FACTOR (1.0 = normal, >1
   * looser, <1 tighter). Applied by `TextRenderer`/`text-advance` as a per-glyph pen-advance
   * multiplier (shapes untouched, unlike `widthFactor`). Default 1.
   */
  tracking?: number;
}

/** Τα πεδία του επίπεδου κειμένου — ό,τι διαβάζουν διάταξη, λαβές, περιγράμματα και server. */
export interface DxfTextShape {
  id: string;
  type: 'text';
  visible: boolean;
  position: Point2D;
  text: string;
  height: number;
  rotation?: number; // in degrees
  /** ADR-344 Phase 6.E: style derived from textNode first-run, used by TextRenderer. */
  textStyle?: DxfTextStyle;
  /**
   * ADR-557 — effective box width (world units) of the grip rectangle. Carried by
   * the scene→DxfText converter so `getTextGrips` / `applyTextGripDrag` read the
   * box width directly (DxfEntityUnion has no `mtext` variant): for MTEXT = the
   * real `MTextEntity.width`; for TEXT = `text.length·height·CHAR_WIDTH·widthFactor`.
   * Absent on legacy paths → the adapter falls back to the TEXT formula.
   */
  width?: number;
  /**
   * ADR-557 — AutoCAD TEXT X-scale (horizontal stretch factor, default 1). Drives
   * the e/w edge resize on a simple TEXT (MTEXT uses `width` instead). Read by the
   * grip adapter and `TextRenderer` (horizontal `ctx.scale(widthFactor, 1)`).
   */
  widthFactor?: number;
  /**
   * ADR-557 — node line-spacing `{ mode, factor }`, carried FLAT by the scene→DxfText
   * converter (the full `textNode` AST is deliberately flattened away — like `textStyle` /
   * `widthFactor`). `TextRenderer` / `text-box` / 3D read the `factor` via
   * `resolveLineSpacingRatio`; without this the render/box path never saw a non-default
   * factor (the ribbon «Διάστιχο» edit did nothing on canvas). Absent → factor 1.
   */
  lineSpacing?: { readonly mode: LineSpacingMode; readonly factor: number };
  /**
   * ADR-635 Φ C.20 — the ADR-344 AST, carried BY REFERENCE (never cloned) so the layout SSoT
   * (`bim/text/text-layout.ts`) can paint each run with ITS OWN colour / font / height.
   *
   * 🔴 Γιατί έσπασε η αρχική «σκόπιμη ισοπέδωση»: το AST ήταν η ΜΟΝΗ πηγή που ήξερε ότι μέσα
   * σε ΕΝΑ MTEXT το AutoCAD αλλάζει χρώμα δεκάδες φορές (`\C1;`/`\C7;`). Με μόνο το `textStyle`
   * (= στυλ του **πρώτου** run) κάθε πολύχρωμο υπόμνημα βαφόταν μονόχρωμο — δεν ήταν
   * ρύθμιση, ήταν απώλεια δεδομένων στη διαδρομή. Οι flat συντομεύσεις (`textStyle`,
   * `lineSpacing`, `width`) **μένουν**: είναι η γρήγορη οδός για όποιον δεν χρειάζεται το AST.
   */
  textNode?: DxfTextNode;
}
