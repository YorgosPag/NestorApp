// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/subapps/dxf-viewer/bim/text/text-advance-style.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:1a95f8548e13a13d37c37c2c37986832cf46fd87132f98e5a1b884b7af046a48

/**
 * ADR-922 §5.1 — «ποιο στυλ μετράει το πλάτος ενός κειμένου;» σε ΕΛΑΦΡΥ φύλλο.
 *
 * Ζούσε μέσα στο `text-box.ts`, που κουβαλά λαβές, πλαίσια και grip-math (129 αρχεία κλείσιμο
 * εισαγωγών). Ο πυρήνας περιγραμμάτων (`text-engine/outline/text-outlines.ts`) τρέχει και στον
 * server, όπου όλα εκείνα είναι βάρος χωρίς νόημα — άρα το ερώτημα μετακόμισε εδώ, με **μόνο**
 * εισαγωγές τύπων. Το `text-box` το επανεξάγει, οπότε κανένας υπάρχων καλών δεν άλλαξε.
 *
 * @module bim/text/text-advance-style
 * @see bim/text/text-box.ts — ο ιστορικός τόπος· επανεξάγει από εδώ
 */

import type { DxfTextShape } from '../../canvas-v2/dxf-canvas/dxf-text-shape';
import type { TextAdvanceStyle } from '../../text-engine/fonts/text-advance';

/** Font/X-scale inputs for the metrics-accurate advance, read off the flat `DxfText`. */
export function advanceStyleOf(text: DxfTextShape): TextAdvanceStyle {
  const style = text.textStyle;
  return {
    fontFamily: style?.fontFamily,
    bold: style?.bold,
    italic: style?.italic,
    widthFactor: text.widthFactor ?? 1,
    // AutoCAD `\T` tracking so the grip/hover box hugs the tracked glyphs (ADR-557 parity).
    tracking: style?.tracking ?? 1,
  };
}
