// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/subapps/dxf-viewer/text-engine/outline/text-outlines.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:82caaa4f05574c1a23366d1251d091e6637427335e30dbeecc019dd844b9dd5c

/**
 * ADR-922 §5.1 · ADR-733 — Ο ΕΝΑΣ πυρήνας «κείμενο → περιγράμματα γλύφων» (καθαρός, φορητός).
 *
 * Ένα `DxfText` (η μορφή που τρώει ο renderer) γίνεται τα **πραγματικά** περιγράμματα opentype
 * των γραμμάτων του, στο τοπικό πλαίσιο του κειμένου, συν το affine που τα πάει στον κόσμο.
 * Δύο καταναλωτές, **ένας** υπολογισμός:
 *   - `systems/explode/explode-text.ts` — flatten → LWPOLYLINE ανά contour (ADR-733, browser)·
 *   - ο rasterizer του server — αληθινές καμπύλες Bézier → SVG `<path>` (ADR-922 §5.1).
 * Πριν από αυτόν, ο server έγραφε `<text font-family="Arial">` χωρίς καμία φορτωμένη
 * γραμματοσειρά ⇒ **μηδέν** κείμενο στη μικρογραφία, και αγνοούσε στοίχιση/περιστροφή/πλάτος/
 * κλίση/MTEXT. Το μάθημα του Autodesk Vault (server με άλλες γραμματοσειρές από τον client ⇒
 * λάθος προεπισκοπήσεις) λύνεται δομικά: ίδια όψη, ίδια διάταξη, ίδιος κώδικας.
 *
 * Parity contract (ADR-635 Φ C.20/C.21/C.26): περπατάμε ΤΟ ΙΔΙΟ `layoutTextBlock` που ζωγραφίζει
 * ο renderer, με τα ΙΔΙΑ SSoT βήματα (πρώτη γραμμή/διάστιχο, στοίχιση, `emSizeForTextHeight`,
 * baseline ανά attachment row όπως το `drawGlyphRunToCanvas`). Ο renderer δουλεύει σε screen
 * y-down· εδώ τα ΙΔΙΑ τοπικά μαθηματικά τρέχουν σε world units και το affine είναι το συζυγές:
 *
 *     world = position + R(θ) · Shear(+tanφ) · Scale(wf, 1) · diag(1, −1) · p_local
 *
 * Το affine είναι **ακριβές** πάνω σε σημεία ελέγχου Bézier — άρα ο server μετασχηματίζει τις
 * καμπύλες χωρίς flatten και χωρίς απώλεια.
 *
 * 🔑 **ΦΟΡΗΤΟΤΗΤΑ (μετρημένη)**: κανένα barrel, κανένα store, κανένα DOM, κανένα `Path2D` —
 * μόνο φύλλα. Οι γραμματοσειρές λύνονται από το ίδιο `fontCache` που γεμίζει ο browser
 * (`cad-font-preload`) ή ο server (`registerFontBytes`, ίδια bytes).
 *
 * Όρια (ADR-733 §2.4): span που δεν λύνει σε φορτωμένη opentype γραμματοσειρά ⇒ ΟΛΟ το κείμενο
 * `null` — τίμιο «δεν γίνεται» αντί για λάθος γεωμετρία. Χαρακτήρες χωρίς γλύφο στην όψη
 * (`.notdef`) **μετριούνται** (`missingGlyphs`) — το αντίστοιχο του «Missing SHX» του AutoCAD,
 * όχι σιωπηλή απώλεια.
 *
 * @module text-engine/outline/text-outlines
 * @see systems/explode/explode-text.ts — ο καταναλωτής του explode
 * @see docs/centralized-systems/reference/adrs/ADR-922-dxf-publish-raster.md §5.1
 * @see docs/centralized-systems/reference/adrs/ADR-733-text-explode-to-geometry.md
 */

import type { Font, Path as OtPath } from 'opentype.js';
import type { Point2D } from '../../rendering/types/point2d';
import type { DxfTextShape } from '../../canvas-v2/dxf-canvas/dxf-text-shape';
import { degToRad } from '../../../../lib/geometry/angle';
import {
  layoutTextBlock, totalExtraLineRatio, hasAnyDecoration, type TextLayoutSpan,
} from '../../bim/text/text-layout';
import { advanceStyleOf } from '../../bim/text/text-advance-style';
// ADR-635 Φ C.26 — anchor SSoTs: ΙΔΙΟΙ χάρτες με renderer/box (και για το 'alphabetic' —
// DXF baseline anchor, group 73 = 0 — που το 3×3 attachment grid δεν εκφράζει).
import { resolveMultilineExtentsFromExtra, verticalAnchorToRow } from '../../bim/text/text-lines';
import { obliqueShearFromAngle } from '../../bim/text/text-oblique';
import { resolveEntityFont, type ResolvedFont } from '../fonts/font-resolver';
import { emSizeForTextHeight } from '../fonts/text-height-scale';
import { measureText } from '../fonts/glyph-renderer';
import {
  anchorBandFraction, baselineOffsetFromAnchor, measureTextGlyphInk,
} from '../fonts/text-vertical-metrics';
// ADR-753 §21 — ΤΟ ΙΔΙΟ βήμα με το `paintLayoutLines`: τα περιγράμματα ξεκινούν εκεί που
// ξεκινούν τα γράμματα που βλέπει ο χρήστης.
import { anchorOffset } from '../fonts/text-horizontal-anchor';
import { TEXT_DECORATION_RATIOS } from '../../config/text-rendering-config';

/** Το affine local(y-down) → world(y-up) του κειμένου, προ-υπολογισμένο μία φορά. */
export interface TextOutlineFrame {
  readonly position: Point2D;
  readonly cos: number;
  readonly sin: number;
  readonly widthFactor: number;
  /** Shear του oblique angle σε world y-up (+tan φ) — το ΙΔΙΟ SSoT που διαβάζει το text-box. */
  readonly shear: number;
}

/** Ένα γράμμα: το opentype path του στο τοπικό (y-down) πλαίσιο, με το ύψος του span του. */
export interface TextGlyphOutline {
  readonly kind: 'glyph';
  readonly path: OtPath;
  /** Ύψος κειμένου του span (world) — κλίμακα για ανοχές flatten/ακρίβεια σειριοποίησης. */
  readonly heightWorld: number;
}

/** Ορθογώνιο διακόσμησης (underline/overline/strikethrough) στο τοπικό (y-down) πλαίσιο. */
export interface TextDecorationOutline {
  readonly kind: 'decoration';
  readonly x: number;
  readonly top: number;
  readonly width: number;
  readonly thickness: number;
}

/** Ένα κομμάτι μελανιού, με τη σειρά εκπομπής (span-προς-span: γράμματα, μετά διακοσμήσεις). */
export type TextOutlinePiece = TextGlyphOutline | TextDecorationOutline;

/** Τα περιγράμματα ενός κειμένου + το affine τους + η μέτρηση γλύφων που λείπουν. */
export interface TextOutlines {
  readonly frame: TextOutlineFrame;
  readonly pieces: readonly TextOutlinePiece[];
  /** Χαρακτήρες (όχι κενά) χωρίς γλύφο στην όψη τους — ζωγραφίζονται ως `.notdef`. */
  readonly missingGlyphs: number;
}

/** world = position + R(θ)·Shear·Scale(wf)·diag(1,−1)·p — βλ. σχόλιο κεφαλίδας. */
export function textLocalToWorld(f: TextOutlineFrame, p: Point2D): Point2D {
  const yUp = -p.y;
  const x = p.x * f.widthFactor + f.shear * yUp;
  return {
    x: f.position.x + x * f.cos - yUp * f.sin,
    y: f.position.y + x * f.sin + yUp * f.cos,
  };
}

/** Οι 4 γωνίες μιας διακόσμησης (τοπικό πλαίσιο), με τη ΜΙΑ σειρά που μοιράζονται όλοι. */
export function decorationCorners(d: TextDecorationOutline): Point2D[] {
  return [
    { x: d.x, y: d.top },
    { x: d.x + d.width, y: d.top },
    { x: d.x + d.width, y: d.top + d.thickness },
    { x: d.x, y: d.top + d.thickness },
  ];
}

function frameOf(text: DxfTextShape): TextOutlineFrame {
  const rad = degToRad(text.rotation ?? 0);
  const wf = typeof text.widthFactor === 'number' && text.widthFactor > 0 ? text.widthFactor : 1;
  return {
    position: text.position,
    cos: Math.cos(rad),
    sin: Math.sin(rad),
    widthFactor: wf,
    shear: obliqueShearFromAngle(text.textStyle?.obliqueAngle),
  };
}

/** Memo key ενός span style — ίδια τριάδα με το `TextRenderer.resolveSpanFont`. */
function fontKeyOf(span: TextLayoutSpan): string {
  const s = span.style;
  return `${s.fontFamily || 'arial'}|${s.bold ? 1 : 0}|${s.italic ? 1 : 0}`;
}

/**
 * Επιλύει ΟΛΕΣ τις γραμματοσειρές του layout πριν παραχθεί οτιδήποτε. Ένα ΜΗ-κενό span
 * χωρίς φορτωμένη opentype γραμματοσειρά ⇒ `null`. Κενά spans δεν απαιτούν γραμματοσειρά.
 */
function resolveLayoutFonts(
  lines: ReturnType<typeof layoutTextBlock>,
): Map<string, ResolvedFont | null> | null {
  const fonts = new Map<string, ResolvedFont | null>();
  for (const line of lines) {
    for (const span of line.spans) {
      const key = fontKeyOf(span);
      if (!fonts.has(key)) {
        fonts.set(key, resolveEntityFont(span.style.fontFamily, {
          bold: !!span.style.bold, italic: span.style.italic,
        }));
      }
      if (span.text.trim() !== '' && fonts.get(key) === null) return null;
    }
  }
  return fonts;
}

/**
 * Per-glyph paths ενός span. `tracking === 1` → `font.getPaths` (kerned, byte-parity με το
 * `stringToPath2D` fast path)· tracking ≠ 1 → per-glyph pen advance × tracking (ίδιος κανόνας
 * με το tracked branch του `stringToPath2D` — τα σχήματα ανέγγιχτα, μόνο τα κενά αλλάζουν).
 */
function glyphPathsOf(
  font: Font, text: string, x: number, baselineY: number, em: number, tracking: number,
): OtPath[] {
  if (tracking === 1) return font.getPaths(text, x, baselineY, em);
  const paths: OtPath[] = [];
  let penX = x;
  for (const ch of text) {
    paths.push(font.getPath(ch, penX, baselineY, em));
    penX += font.getAdvanceWidth(ch, em) * tracking;
  }
  return paths;
}

/** Χαρακτήρες (όχι κενά) χωρίς γλύφο στην όψη — `.notdef` = δείκτης 0 κατά OpenType. */
function countMissingGlyphs(font: Font, text: string): number {
  let missing = 0;
  for (const ch of text) {
    if (!/\s/.test(ch) && font.charToGlyphIndex(ch) === 0) missing++;
  }
  return missing;
}

/** Ο συλλέκτης της εκπομπής — με τη σειρά που ζωγραφίζει ο renderer. */
interface OutlineSink {
  readonly pieces: TextOutlinePiece[];
  missingGlyphs: number;
}

/**
 * Διακοσμήσεις run, με ΤΑ ΙΔΙΑ κλάσματα em που ζωγραφίζει ο renderer (`TEXT_DECORATION_RATIOS`).
 * Θέσεις από το text origin του span, όπως το `paintDecorations`· το `baselineVOffset` έρχεται
 * από το `anchorBandFraction` SSoT (ADR-635 Φ C.26).
 */
function emitSpanDecorations(
  sink: OutlineSink, span: TextLayoutSpan, x: number, y: number, em: number, baseline: CanvasTextBaseline,
): void {
  const s = span.style;
  const ink = measureTextGlyphInk(span.text, { fontFamily: s.fontFamily, bold: s.bold, italic: s.italic });
  const baselineVOffset = anchorBandFraction(baseline, { ascent: ink.fontAscent, descent: ink.fontDescent });
  const { UNDERLINE_EM, OVERLINE_EM, STRIKETHROUGH_EM, THICKNESS_EM } = TEXT_DECORATION_RATIOS;
  const thickness = em * THICKNESS_EM;
  const rows: Array<[boolean, number]> = [
    [span.decoration.underline, UNDERLINE_EM],
    [span.decoration.overline, OVERLINE_EM],
    [span.decoration.strikethrough, STRIKETHROUGH_EM],
  ];
  for (const [active, ratio] of rows) {
    if (!active) continue;
    sink.pieces.push({
      kind: 'decoration', x, top: y + em * (ratio - baselineVOffset), width: span.widthWorld, thickness,
    });
  }
}

/** ΕΝΑ span → γράμματα + διακοσμήσεις, στο τοπικό (y-down) πλαίσιο του κειμένου. */
function emitSpan(
  sink: OutlineSink, span: TextLayoutSpan, x: number, y: number,
  baseline: CanvasTextBaseline, resolved: ResolvedFont | null,
): void {
  const em = emSizeForTextHeight(span.heightWorld, resolved);
  if (resolved && span.text.trim() !== '') {
    // ADR-635 Φ C.26 — anchor → baseline από το SSoT (world y-up), αρνητικό για το y-down
    // τοπικό πλαίσιο: το ΙΔΙΟ βήμα με το `drawGlyphRunToCanvas`.
    const m = measureText(resolved.font, span.text, em);
    const baselineY = y - baselineOffsetFromAnchor(baseline, { ascent: m.ascent, descent: m.descent });
    const tracking = span.style.tracking != null && span.style.tracking > 0 ? span.style.tracking : 1;
    for (const path of glyphPathsOf(resolved.font, span.text, x, baselineY, em, tracking)) {
      sink.pieces.push({ kind: 'glyph', path, heightWorld: span.heightWorld });
    }
    sink.missingGlyphs += countMissingGlyphs(resolved.font, span.text);
  }
  if (hasAnyDecoration(span.decoration)) emitSpanDecorations(sink, span, x, y, em, baseline);
}

/**
 * Τα περιγράμματα ενός κειμένου, ή `null` όταν δεν γίνεται (μη θετικό ύψος, span χωρίς
 * φορτωμένη opentype όψη). Κενό κείμενο ⇒ κενά `pieces` (κανένα μελάνι), όχι `null`.
 */
export function textOutlinesOf(text: DxfTextShape): TextOutlines | null {
  const height = text.height;
  if (!(Number.isFinite(height) && height > 0)) return null;
  const layout = layoutTextBlock(text, height, advanceStyleOf(text));
  const fonts = resolveLayoutFonts(layout);
  if (!fonts) return null;

  const baseline: CanvasTextBaseline = text.textStyle?.textBaseline ?? 'top';
  const align = text.textStyle?.textAlign ?? 'left';
  // ADR-635 Φ C.26 — προς τα πού μεγαλώνει το πολύγραμμο μπλοκ: από το SSoT ('alphabetic' → 'B').
  const row = verticalAnchorToRow(baseline);
  const sink: OutlineSink = { pieces: [], missingGlyphs: 0 };
  // Ίδια κατακόρυφη τοποθέτηση με τον renderer: πρώτη γραμμή στο −topAdd·height, κάθε
  // επόμενη πέφτει κατά ΤΟ ΔΙΚΟ ΤΗΣ διάστιχο (`\ps` ανά παράγραφο — ADR-635 Φ C.21 Δ).
  let y = -resolveMultilineExtentsFromExtra(row, totalExtraLineRatio(layout)).topAdd * height;
  for (let i = 0; i < layout.length; i++) {
    const line = layout[i];
    if (i > 0) y += line.spacingRatio * height;
    // Στοίχιση γραμμής (αγκύρωση L/C/R) + στοίχιση παραγράφου (`xOffsetWorld`) — η ίδια
    // σειρά εφαρμογής με το `paintLayoutLines` του renderer.
    const xLine = anchorOffset(align, line.widthWorld) + line.xOffsetWorld;
    for (const span of line.spans) {
      // ADR-737 §11-2 — το `\A#;` μετακινεί το span μέσα στη γραμμή (SSoT σε y-πάνω ⇒ αφαίρεση).
      const font = fonts.get(fontKeyOf(span)) ?? null;
      emitSpan(sink, span, xLine + span.xWorld, y - span.yOffsetWorld, baseline, font);
    }
  }
  return { frame: frameOf(text), pieces: sink.pieces, missingGlyphs: sink.missingGlyphs };
}
