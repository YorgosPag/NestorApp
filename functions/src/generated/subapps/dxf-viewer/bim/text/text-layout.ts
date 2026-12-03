// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/subapps/dxf-viewer/bim/text/text-layout.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:290f3707ab101d4f5baec0e5550a60bef143d05a1176ed2963660a78be1d66d9

/**
 * 🏢 ENTERPRISE — MTEXT visual layout SSoT (ADR-635 Φ C.20/C.21).
 *
 * Turns a `DxfText` into the VISUAL lines that are actually painted: word-wrapped inside the
 * MTEXT column (group 41), with `\t` resolved to real tab stops, and with the per-run style
 * (colour / font / weight / height / decorations) preserved on each span.
 *
 * ── Why this module exists ───────────────────────────────────────────────────────────────
 * Everything downstream used to consume the FLAT `text` string and one style:
 *   1. **No wrapping.** `splitTextLines` breaks only on `\n` (an explicit `\P`), so a 2.800-
 *      character paragraph was painted as ONE line running far outside the drawing.
 *   2. **No tab stops.** Even after `^I` became a real `\t` (tokenizer), a tab has no glyph —
 *      every tab-aligned column collapsed.
 *   3. **One colour for the whole block.** `extractFirstRunStyle` takes the FIRST run and
 *      applies it everywhere, while AutoCAD switches colour dozens of times inside one MTEXT.
 *
 * ── Parity contract (ADR-557 + ADR-635 Φ C.21) ───────────────────────────────────────────
 * The renderer and the box/grip math MUST agree on the line set. Both call `layoutTextBlock`,
 * so the wrap decision is made ONCE. Measurement is in WORLD units via the existing
 * `measureTextAdvanceWorld` SSoT — the same metric the box already used — so wrapping is
 * zoom-independent, exactly like AutoCAD. **Φ C.21:** each span additionally carries the exact
 * style object it was measured with, so the painter cannot resolve a different font/weight
 * than the measurer did (see `text-layout-types.ts` for the incident this prevents).
 *
 * ── Deliberately NOT imported ────────────────────────────────────────────────────────────
 * `text-box.ts` (which consumes this) is not imported back: height + font style arrive as
 * parameters, so there is no cycle.
 *
 * Pure: zero React / DOM / THREE / Firestore deps (the lazy CSS `measureText` fallback lives
 * inside `measureTextAdvanceWorld` and is `typeof document`-guarded there).
 *
 * @module bim/text/text-layout
 */

import type { DxfTextShape } from '../../canvas-v2/dxf-canvas/dxf-text-shape';
// ADR-922 §5.1 — από το ΦΥΛΛΟ, όχι από το barrel `text-engine/fonts`: το barrel σέρνει font-loader →
// firebase client, και η διάταξη τρέχει πλέον και στον server (μικρογραφία/PNG δημοσίευσης).
import { measureTextAdvanceWorld, type TextAdvanceStyle } from '../../text-engine/fonts/text-advance';
import type { TextVerticalAnchor } from '../../text-engine/types/text-ast.types';
import { fittingPrefixLengthByWord } from '../../../../lib/text/text-fit';
import { sourceLinesOf } from './text-layout-source';
import { applyParagraphJustification } from './text-layout-justify';
import { resolveLineSpacingRatio } from './text-lines';
import { spanVerticalOffsetWorld, type TextVerticalAlign } from './text-vertical-align';
import type { SourceLine, SourcePiece, TextLayoutLine, TextLayoutSpan } from './text-layout-types';

export type {
  TextLayoutLine, TextLayoutSpan, TextSpanDecoration, ParagraphJustification,
} from './text-layout-types';
export { hasAnyDecoration, NO_DECORATION } from './text-layout-types';

/**
 * Default tab-stop interval, in **em** (multiples of the text height), used when the MTEXT
 * carries no explicit `\pt` stops — which is the overwhelmingly common case (the AutoCAD
 * sample that exposed this has 149 tabs and ZERO explicit stops).
 *
 * Το `4` στηρίζεται σε **δύο ανεξάρτητες πηγές που συμφωνούν**:
 *   1. Ο χάρακας του συντάκτη MTEXT δείχνει προεπιλεγμένες στάσεις στο 4, 8, 12 — και οι μονάδες
 *      του χάρακα είναι πολλαπλάσια του ύψους χαρακτήρα (BricsCAD forum, ίδια σύμβαση με AutoCAD).
 *   2. Εμπειρική βαθμονόμηση από στιγμιότυπο AutoCAD του ΙΔΙΟΥ σχεδίου: η στήλη ημερομηνιών μετά
 *      από 3 tab πέφτει στα ≈16,4 em ⇒ βήμα ≈4,1 em.
 *
 * ⚠️ Δεν το βρήκα σε **επίσημη** προδιαγραφή της Autodesk (το ezdxf τεκμηριώνει τη μονάδα, όχι την
 * προεπιλογή). Αν κάποια στοίχιση δεν ταιριάζει οπτικά, αυτός είναι ο **ΕΝΑΣ** αριθμός που
 * αλλάζει — μην κυνηγήσεις τον αλγόριθμο.
 */
export const MTEXT_DEFAULT_TAB_INTERVAL_EM = 4;

// ── Tab stops ─────────────────────────────────────────────────────────────────

/**
 * Tab stops in WORLD units, ascending. Explicit `\pt` stops win when the MTEXT declares them;
 * otherwise the uniform default ladder (`nextTabStop`).
 *
 * ⚠️ **ΜΟΝΑΔΑ: em, ΟΧΙ μονάδες σχεδίου.** Οι θέσεις στηλοθετών (και οι εσοχές) στο MTEXT είναι
 * **πολλαπλάσια του ύψους χαρακτήρα** — τεκμηριωμένο στο ezdxf («Indentation and tabulator stops
 * are multiples of the default MText text height stored in `MText.dxf.char_height`»). Ένα `t3` σε
 * κείμενο ύψους 0,8 σημαίνει 2,4 μονάδες, όχι 3. Χωρίς τον πολλαπλασιασμό, μια στάση «3» έπεφτε
 * ουσιαστικά πάνω στην αρχή της γραμμής σε σχέδιο σε mm.
 */
function resolveTabStops(tabsEm: readonly number[] | undefined, height: number): readonly number[] {
  if (!tabsEm || tabsEm.length === 0) return [];
  return tabsEm
    .filter(t => Number.isFinite(t) && t > 0)
    .map(t => t * height)
    .sort((a, b) => a - b);
}

/** The first stop strictly right of `x`; falls back to the uniform default ladder. */
function nextTabStop(x: number, stops: readonly number[], height: number): number {
  for (const stop of stops) if (stop > x) return stop;
  const step = MTEXT_DEFAULT_TAB_INTERVAL_EM * height;
  if (step <= 0) return x;
  return (Math.floor(x / step) + 1) * step;
}

// ── Line building ─────────────────────────────────────────────────────────────

/** Mutable accumulator for the line currently being filled. */
class LineBuilder {
  private spans: TextLayoutSpan[] = [];
  /** Το ακατέργαστο `\A#;` κάθε span, σε παράλληλη σειρά — λύνεται στο `flush`. */
  private aligns: Array<TextVerticalAlign | undefined> = [];
  private x = 0;
  readonly lines: TextLayoutLine[] = [];

  /** Η αγκύρωση της οντότητας — ο ΕΝΑΣ όρος αλλαγής βάσης του `\A` (βλ. text-vertical-align). */
  constructor(private readonly anchor: TextVerticalAnchor | undefined) {}

  get cursor(): number { return this.x; }
  get isEmpty(): boolean { return this.spans.length === 0 && this.x === 0; }

  /** Διάστιχο (em) που ισχύει για τις γραμμές που κλείνουν από δω και πέρα. */
  private spacingRatio = 0;

  moveTo(x: number): void { this.x = x; }

  useSpacing(ratio: number): void { this.spacingRatio = ratio; }

  /**
   * ADR-635 Φ C.21 — το span κρατά ΤΟ ΙΔΙΟ `style` object με το οποίο μετρήθηκε το `width`
   * (καμία αντιγραφή πεδίων, καμία «προαιρετικότητα» που θα ζητούσε κληρονομιά κατάντη).
   */
  push(text: string, width: number, piece: SourcePiece): void {
    this.spans.push({
      text,
      xWorld: this.x,
      widthWorld: width,
      heightWorld: piece.heightWorld,
      style: piece.style,
      decoration: piece.decoration,
      // Προσωρινό: η πραγματική τιμή απαιτεί το ψηλότερο span ΤΗΣ ΓΡΑΜΜΗΣ (→ `flush`).
      yOffsetWorld: 0,
      ...(piece.color ? { color: piece.color } : {}),
    });
    this.aligns.push(piece.verticalAlign);
    this.x += width;
  }

  /**
   * ADR-737 §11-2 — το `\A#;` λύνεται ΕΔΩ και όχι νωρίτερα: η αναφορά του είναι το ψηλότερο
   * κομμάτι **της οπτικής γραμμής**, που υπάρχει μόνο αφού κλείσουν στηλοθέτες + αναδίπλωση.
   */
  private withVerticalAlign(): TextLayoutSpan[] {
    const tallest = this.spans.reduce((m, s) => Math.max(m, s.heightWorld), 0);
    return this.spans.map((span, i) => {
      const dy = spanVerticalOffsetWorld(this.aligns[i], this.anchor, span.heightWorld, tallest);
      return dy === 0 ? span : { ...span, yOffsetWorld: dy };
    });
  }

  /** Close the current line (even when empty — an empty source line is a real blank line). */
  flush(): void {
    const spans = this.withVerticalAlign();
    const width = spans.reduce((m, s) => Math.max(m, s.xWorld + s.widthWorld), 0);
    this.lines.push({
      spans, widthWorld: width, xOffsetWorld: 0, spacingRatio: this.spacingRatio,
    });
    this.spans = [];
    this.aligns = [];
    this.x = 0;
  }
}

/**
 * Largest prefix of `text` that fits in `available` world units. Prefers a word boundary;
 * falls back to a character cut when a single word is wider than the whole column (AutoCAD
 * does the same rather than overflowing indefinitely). Returns 0 when nothing fits.
 *
 * ADR-739 Φ.Δ βήμα 5 — το **χαρακτηρο-επίπεδο** σκέλος μετακόμισε στο `text-fit.ts` επειδή
 * απέκτησε δεύτερο καταναλωτή (περικοπή κελιού πίνακα).
 *
 * ADR-739 Φ.Δ βήμα 6 — και η **προτίμηση λέξης** μετακόμισε, για τον ίδιο ακριβώς λόγο: ο
 * επεκτεινόμενος επεξεργαστής κελιού αναδιπλώνει κι αυτός σε όρια λέξης, σε px αντί για
 * μονάδες σχεδίου. Εδώ μένει **μόνο** το δέσιμο του μετρητή σε αυτό το `piece` — δηλαδή η
 * μόνη γνώση που είναι όντως τοπική. Ο βρόχος είναι πλέον ΕΝΑΣ (N.18).
 */
function fittingPrefixLength(text: string, available: number, piece: SourcePiece): number {
  return fittingPrefixLengthByWord(text, available, (s) =>
    measureTextAdvanceWorld(s, piece.heightWorld, piece.style),
  );
}

/** Append one piece's text to the builder, wrapping at `frame` as needed. */
function emitPiece(builder: LineBuilder, piece: SourcePiece, frame: number): void {
  let rest = piece.text;
  while (rest.length > 0) {
    const width = measureTextAdvanceWorld(rest, piece.heightWorld, piece.style);
    if (builder.cursor + width <= frame) { builder.push(rest, width, piece); return; }

    const cut = fittingPrefixLength(rest, frame - builder.cursor, piece);
    if (cut <= 0) {
      // Nothing fits on the remainder of this line. Wrap and retry — unless the line is
      // already empty, in which case forcing at least one character avoids an infinite loop.
      if (!builder.isEmpty) { builder.flush(); continue; }
      const forced = rest.slice(0, 1);
      builder.push(forced, measureTextAdvanceWorld(forced, piece.heightWorld, piece.style), piece);
      rest = rest.slice(1);
      continue;
    }
    // Το κενό στο οποίο έσπασε η γραμμή είναι **διαχωριστικό, όχι περιεχόμενο**: μένοντας στο
    // τέλος θα φούσκωνε το πλάτος της γραμμής (άρα και το κουτί/λαβές) με αόρατο κενό, και θα
    // χαλούσε τη δεξιά/κεντρική στοίχιση. Ο διαχωριστής πέφτει και από τις δύο πλευρές.
    const head = rest.slice(0, cut).replace(/ +$/, '');
    if (head) builder.push(head, measureTextAdvanceWorld(head, piece.heightWorld, piece.style), piece);
    builder.flush();
    rest = rest.slice(cut).replace(/^ +/, '');
  }
}

/**
 * ADR-635 Φ C.21 (Δ) — το διάστιχο (em) που ισχύει για ΑΥΤΗ την πηγαία γραμμή.
 *
 * `base` είναι το διάστιχο **οντότητας** (`resolveLineSpacingRatio`: μονό διάστιχο AutoCAD ×
 * τον συντελεστή του κωδ. 44). Ο συντελεστής **παραγράφου** (`\psm0.9;`) πέφτει πολλαπλασιαστικά
 * πάνω του: και οι δύο έχουν προεπιλογή 1, οπότε η σύνθεση είναι ουδέτερη όταν δηλώνεται μόνο
 * ο ένας — η μόνη περίπτωση που εμφανίζεται σε πραγματικά αρχεία.
 *
 * `at-least` («τουλάχιστον») μεγαλώνει ώστε να χωρέσει τον **ψηλότερο** χαρακτήρα της γραμμής —
 * γι' αυτό υπολογίζεται ΜΕΤΑ τη διάταξη, όταν τα ύψη των span είναι γνωστά. `exact` («ακριβώς»)
 * είναι σκόπιμα σταθερό: αυτή ΕΙΝΑΙ η σημασία του — αγνοεί τα ύψη χαρακτήρων.
 */
function spacingRatioOf(line: SourceLine, base: number, height: number): number {
  const ratio = base * line.spacingFactor;
  if (line.spacingMode !== 'at-least' || !(height > 0)) return ratio;
  // Το ψηλότερο `\H…x;` της γραμμής, σε em του ύψους μπλοκ.
  const tallestEm = line.pieces.reduce((m, p) => Math.max(m, p.heightWorld), 0) / height;
  return tallestEm > 1 ? Math.max(ratio, base * tallestEm) : ratio;
}

/** Lay out ONE source line: tabs → stops, overflow → wrapped visual lines. */
function layoutSourceLine(
  line: SourceLine, frame: number, height: number, builder: LineBuilder,
): void {
  const stops = resolveTabStops(line.tabsEm, height);
  for (const piece of line.pieces) {
    const parts = piece.text.split('\t');
    for (let i = 0; i < parts.length; i++) {
      if (i > 0) builder.moveTo(nextTabStop(builder.cursor, stops, height));
      if (parts[i]) emitPiece(builder, { ...piece, text: parts[i] }, frame);
    }
  }
  builder.flush();
}

// ── Public entry point ────────────────────────────────────────────────────────

/**
 * The VISUAL lines of a text block. `height` is the block height (world) and `style` the
 * entity-level font/X-scale — both supplied by the caller so this module never imports
 * `text-box.ts` (no cycle).
 *
 * An MTEXT column (`text.width`, group 41) drives the wrap. Without it — every simple TEXT
 * and every MTEXT AutoCAD wrote with `41 = 0` («auto», no column) — nothing wraps and the
 * result is byte-equivalent to the old `splitTextLines` path.
 */
export function layoutTextBlock(
  text: DxfTextShape, height: number, style: TextAdvanceStyle,
): readonly TextLayoutLine[] {
  const frame = text.width != null && text.width > 0 ? text.width : Number.POSITIVE_INFINITY;
  const sources = sourceLinesOf(text, style, height);

  // ADR-737 §11-2 — η αγκύρωση διαβάζεται από ΤΟ ΙΔΙΟ `textStyle` που διαβάζουν και οι δύο
  // ζωγράφοι (`TextRenderer.baselineMode`, `explodeTextEntity.baseline`) με την ίδια προεπιλογή,
  // ώστε να μη χρειαστεί νέα παράμετρος — και να μην μπορεί κάποιος καλών να δώσει άλλη.
  const builder = new LineBuilder(text.textStyle?.textBaseline);
  const baseSpacing = resolveLineSpacingRatio(text);
  for (const line of sources) {
    builder.useSpacing(spacingRatioOf(line, baseSpacing, height));
    // ADR-635 Φ C.21 (Γ) — η στοίχιση παραγράφου εφαρμόζεται ΑΝΑ ΠΗΓΑΙΑ ΓΡΑΜΜΗ, μόλις είναι
    // γνωστό σε πόσες οπτικές γραμμές αναδιπλώθηκε: χωρίς αυτό δεν ξέρεις ποια είναι η
    // «τελευταία» — και η τελευταία είναι ακριβώς αυτή που ΔΕΝ τεντώνεται.
    const start = builder.lines.length;
    layoutSourceLine(line, frame, height, builder);
    applyParagraphJustification(builder.lines, start, line.justification, frame);
  }
  return builder.lines;
}

/**
 * ADR-635 Φ C.21 (Δ) — το ΕΠΙΠΛΕΟΝ κατακόρυφο ύψος του μπλοκ πέρα από μία γραμμή, σε em.
 *
 * Δεν είναι `(πλήθος − 1) × σταθερό διάστιχο`: με `\ps` ανά παράγραφο κάθε γραμμή μπορεί να
 * έχει διαφορετικό βήμα, οπότε το άθροισμα είναι η ΜΟΝΗ σωστή απάντηση. Το ίδιο άθροισμα
 * χρησιμοποιούν renderer (θέση γραμμής) και κουτί/λαβές (ύψος) — μία απόφαση, δύο καταναλωτές.
 */
export function totalExtraLineRatio(lines: readonly TextLayoutLine[]): number {
  let sum = 0;
  for (let i = 1; i < lines.length; i++) sum += lines[i].spacingRatio;
  return sum;
}

/** The plain string of each visual line — for consumers that only need the text, not spans. */
export function layoutLineStrings(
  text: DxfTextShape, height: number, style: TextAdvanceStyle,
): string[] {
  return layoutTextBlock(text, height, style).map(l => l.spans.map(s => s.text).join(''));
}
