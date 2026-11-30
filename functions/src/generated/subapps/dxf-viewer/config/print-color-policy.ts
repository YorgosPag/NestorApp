// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/subapps/dxf-viewer/config/print-color-policy.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:1214d53dfb20a6e26f41944cd2ad41cc8268f8e2cbc047e7e38f819faefae340

/**
 * ADR-454 — Print Plot Style policy (AutoCAD CTB / Revit print, 2D-only).
 *
 * Pure SSoT that maps an entity's resolved screen colour to a **print-safe**
 * colour for white-paper output, plus the active print DPI for ISO lineweights.
 *
 * The live 2D canvas renders on a dark background, so white / by-layer-white /
 * neutral (null → canvas token) strokes are invisible on a white PDF page. This
 * module remaps them to visible ink, with four plot-style modes mirroring the
 * AutoCAD plot-style table (CTB) families:
 *
 *   - `colour`     — white-safe colour: near-white / ACI 7 / null → black,
 *                    every other colour kept as-is (BIM category colours survive).
 *   - `monochrome` — all ink black (Revit default for technical drawings).
 *   - `grayscale`  — luminance → grey (near-white / null → black so it stays visible).
 *   - `by-pen`     — CTB ACI→pen remap (Slice 5, currently falls back to `colour`).
 *
 * **Activation model (ADR-040 compliant by construction)**: a module-level
 * singleton mirrors the existing `_activePenTable` / `setPenTableSource` pattern in
 * `bim-line-weight-resolver.ts`. The print capture path calls `setPrintColorPolicy`
 * immediately before `renderer.render()` and `clearPrintColorPolicy()` in a
 * `finally` — a synchronous call chain on a one-shot offscreen canvas, so there is
 * zero concurrency risk and zero impact on the live hot path (the singleton stays
 * `null` during normal interactive rendering, a single boolean branch).
 *
 * @module subapps/dxf-viewer/config/print-color-policy
 * @see docs/centralized-systems/reference/adrs/ADR-454-print-plot-style.md
 */

import { parseColor, parseHex, rgbToHex, luminance601 as luminance, channelToHex as toHex, type Rgb } from './color-math';
import { adaptColorForSurface } from './contrast-adaptation';
// ADR-922 §3.15 B0 — relative (not `@/`): this policy is projected into Cloud Functions with the server raster (ADR-874).
import { PAPER_BLACK_INK, survivesAsInk } from '../../../lib/color/paper-ink';

/** AutoCAD CTB / Revit plot-style families — the ONE enumeration; the type derives from it. */
export const PRINT_PLOT_STYLES = ['colour', 'monochrome', 'grayscale', 'by-pen'] as const;

export type PrintPlotStyle = (typeof PRINT_PLOT_STYLES)[number];

export interface PrintColorPolicy {
  /** Active plot-style mode. */
  style: PrintPlotStyle;
  /** Physical print DPI used for ISO lineweight mm → px conversion. */
  dpi: number;
  /**
   * ADR-909 Β2.5 — το **δάπεδο πάχους** αυτής της απόδοσης, σε px της εικόνας. Παραλείπεται ⇒ 1 px
   * (χαρτί: η εκτύπωση ζωγραφίζει τα πραγματικά πάχη). Το ορίζει μόνο ό,τι θα **μικρύνει** πριν το δει
   * άνθρωπος — μια εικόνα 4096 px που η αγγελία δείχνει στα 1024 κάνει τη γραμμή του 1 px ένα τέταρτο pixel.
   */
  minLineWidthPx?: number;
  /**
   * ADR-909 Γ2.1 — το **δάπεδο αντίθεσης μελανιού** προς το χαρτί (WCAG, π.χ. 3.0). Παραλείπεται ⇒ κανένα:
   * το χρώμα του σχεδιαστή τυπώνεται αυτούσιο (το κίτρινο του μηχανικού μένει κίτρινο). Το ορίζει μόνο ό,τι
   * πάει **στο κοινό**: εκεί μια κίτρινη γραμμή 1,1:1 πάνω σε λευκό δεν είναι επιλογή, είναι γραμμή που λείπει.
   * Ρόλος `'ink'` μόνο, σε `colour` / `by-pen` **και** `grayscale`· ίδια απόχρωση, όσο σκούρο χρειάζεται.
   */
  minInkContrast?: number;
}

const PRINT_BLACK = PAPER_BLACK_INK;

/**
 * **Το χαρτί** — η επιφάνεια κάθε print pass (ADR-454 / ADR-909 Β2.5). ΜΙΑ πηγή: ό,τι ρωτά «πάνω σε τι
 * ζωγραφίζω τώρα;» ενώ τρέχει εκτύπωση παίρνει αυτό, **ποτέ** το φόντο του ζωντανού καμβά.
 */
// eslint-disable-next-line design-system/no-hardcoded-colors -- χαρτί παραδοτέου, όχι θέμα UI
export const PRINT_PAPER_HEX = '#ffffff';

// ADR-909 · ADR-922 §3.10 — ο κανόνας «επιβιώνει ως μελάνι;» (ACI 7 / σχεδόν λευκό ⇒ μαύρο) ζει στο φορητό
// `lib/color/paper-ink`, ώστε εκτυπωτής ΚΑΙ μικρογραφία DXF του server να απαντούν το ΙΔΙΟ. Εδώ μόνο ξαναεξάγεται:
// ένα δεύτερο κατώφλι σε άλλο αρχείο θα ήταν δύο πηγές για την ίδια απόφαση (ADR-739 Φ.Ε/Φ4).
export { survivesAsInk };

/**
 * 🔴 ADR-739 Φ.Ε/Φ1 — **μελάνι ή φόντο;** Ο κανόνας «κοντά στο λευκό → μαύρο» δεν είναι
 * καθολικός: είναι κανόνας **ορατότητας μελανιού** σε λευκό χαρτί.
 *
 * - `'ink'` (προεπιλογή) — γραμμές, κείμενο, βέλη. Ένα σχεδόν-λευκό μελάνι σε λευκό χαρτί
 *   είναι **αόρατο**, άρα γίνεται μαύρο. Αυτή είναι η ιστορική, σωστή συμπεριφορά.
 * - `'fill'` — συμπαγή γεμίσματα (γραμμοσκίαση solid, γέμισμα κελιού πίνακα). Εδώ ο ίδιος
 *   κανόνας είναι **καταστροφικός**: ένα `#EDEDED` φόντο κεφαλίδας τυπωνόταν **συμπαγές
 *   μαύρο** και κατάπινε τα ίδια του τα γράμματα. Ένα σχεδόν-λευκό φόντο σε λευκό χαρτί
 *   *οφείλει* να είναι αδιόρατο — αυτό ζήτησε ο σχεδιαστής και αυτό βλέπει στην οθόνη.
 *
 * Το `monochrome` **δεν** εξαιρείται: εκεί ο χρήστης ζητά ρητά «όλα μαύρα» (AutoCAD
 * `monochrome.ctb`), και ένα γεμισμένο πλακάκι είναι μέρος του «όλα».
 *
 * - `'tint'` (ADR-909 Β2.5) — το **ημιδιαφανές σώμα** ενός μέλους BIM (poché κολόνας/τοίχου/πλάκας). Δεν
 *   είναι μελάνι του σχεδιαστή, είναι **τόνος**: στο `monochrome` γίνεται **γκρι της δικής του
 *   φωτεινότητας** (Revit «Black Lines»: γραμμές μαύρες, *solid patterns in grayscale*). Μαύρο εδώ θα
 *   έσβηνε τη διαφορά ανάμεσα σε ανοιχτό και σκούρο υλικό — ό,τι ακριβώς κρατά το Revit.
 */
export type PlotColorRole = 'ink' | 'fill' | 'tint';

/**
 * ADR-909 Β2.6 — **τυπώνεται αυτή η εικόνα σε κλίμακα του γκρι;** Μία απάντηση για κάθε raster που φτάνει
 * στο χαρτί (εικόνα υλικού γραμμοσκίασης, «γυμνή» εικόνα).
 *
 * Revit «Black Lines»: *«All raster images and solid patterns print in grayscale»* — οι γραμμές μαυρίζουν,
 * η εικόνα **όχι** (μια μαύρη εικόνα δεν είναι εικόνα), ούτε μένει έγχρωμη (το AutoCAD `monochrome.ctb`
 * την αφήνει έγχρωμη, και είναι το γνωστό παράπονο: ασπρόμαυρο σχέδιο με μία χρωματιστή φωτογραφία).
 */
export function plotStyleGreysImages(style: PrintPlotStyle): boolean {
  return style === 'monochrome' || style === 'grayscale';
}

function greyOf(rgb: Rgb): string {
  const lum = toHex(luminance(rgb) * 255);
  return `#${lum}${lum}${lum}`;
}

/**
 * ADR-909 Γ2.1 — **το δάπεδο αντίθεσης μελανιού**: αν η πολιτική το δηλώνει, το χρώμα σκουραίνει **όσο ακριβώς
 * χρειάζεται** για να το φτάσει απέναντι στο χαρτί, με την ίδια απόχρωση. Κίτρινο `#c8c800` (1,8:1) ⇒ λαδί 3:1·
 * ό,τι ήδη το φτάνει μένει αυτούσιο. Η μαθηματική είναι η **ίδια** που κρατά ορατές τις γραμμές στη σκούρα
 * οθόνη (`adaptColorForSurface`) — εδώ με επιφάνεια το χαρτί.
 *
 * 🔴 Γιατί κανόνας και όχι πίνακας τύπου CTB: ο πίνακας δεν μπορεί να απαριθμήσει True Color — το τεκμηριωμένο
 * κενό του AutoCAD (True Color αγνοεί το `monochrome.ctb`). Ο κανόνας ισχύει για **κάθε** χρώμα.
 */
function withInkContrastFloor(hex: string, policy: PrintColorPolicy): string {
  return policy.minInkContrast === undefined
    ? hex
    : adaptColorForSurface(hex, PRINT_PAPER_HEX, policy.minInkContrast);
}

/**
 * Map a resolved entity colour to a print-safe colour under the given policy.
 *
 * Always returns a concrete `#rrggbb` string (never null) so callers can feed it
 * straight to `ctx.strokeStyle` / leaf renderers without a token fallback that
 * would re-introduce the invisible-on-white problem.
 *
 * @param colorHex resolved screen colour, or `null` (BIM neutral → canvas token).
 * @param colorAci ACI index when known (Track A raw DXF), else `null`.
 * @param policy   active print colour policy.
 * @param role     ink (default, historic behaviour) vs solid fill — see {@link PlotColorRole}.
 */
export function applyPlotColor(
  colorHex: string | null,
  colorAci: number | null,
  policy: PrintColorPolicy,
  role: PlotColorRole = 'ink',
): string {
  const rgb = colorHex ? parseHex(colorHex) : null;
  if (policy.style === 'monochrome') {
    return role === 'tint' && rgb !== null ? greyOf(rgb) : PRINT_BLACK;
  }

  // Άγνωστο χρώμα (BIM neutral token) → μαύρο σε ΚΑΘΕ ρόλο: δεν υπάρχει χρώμα να κρατηθεί.
  if (rgb === null) return PRINT_BLACK;
  // ACI 7 (white pen) or near-white → black INK. A fill keeps its colour (see PlotColorRole).
  const forcedWhite = role === 'ink' && colorHex !== null && !survivesAsInk(colorHex, colorAci);

  if (forcedWhite) return PRINT_BLACK;
  // 'grayscale' → luminance grey · 'colour' and 'by-pen' (Slice 5 fallback): colour preserved.
  const plotted = policy.style === 'grayscale' ? greyOf(rgb) : `#${toHex(rgb.r)}${toHex(rgb.g)}${toHex(rgb.b)}`;
  return role === 'ink' ? withInkContrastFloor(plotted, policy) : plotted;
}

/** A plotted paint: the paper colour (`#rrggbb`) and its opacity, kept apart (SVG `fill-opacity` · canvas `rgba`). */
export interface PlottedPaint {
  readonly hex: string;
  readonly alpha: number;
}

/**
 * ADR-922 §3.15 B0 — **any CSS colour (`#hex` · `rgb()` · `rgba()`) as it lands on paper**: the ONE rule that
 * both the canvas print pass and the server raster ask (never a second copy per device).
 *
 * The colour goes through {@link applyPlotColor}; the opacity depends on the role:
 *   - `'ink'` — **opaque**, full colour (ADR-909 Γ2.2: AutoCAD «Plot transparency» is off by default, in Revit
 *     transparency belongs to surfaces, never to lines);
 *   - `'fill'` · `'tint'` — the **source opacity survives**: a translucent body printed opaque would swallow
 *     the whole plan (ADR-909 Β2.5).
 *
 * 🔴 Why it exists: {@link applyPlotColor} reads `#hex` only — an `rgba(…, 0.2)` body tint was «unknown colour»
 * and came out **solid opaque black**. Unparseable / `null` colour ⇒ the neutral ink, opaque.
 */
export function plotPaint(color: string | null, policy: PrintColorPolicy, role: PlotColorRole = 'ink'): PlottedPaint {
  const parsed = color === null ? null : parseColor(color);
  if (parsed === null) return { hex: applyPlotColor(null, null, policy, role), alpha: 1 };
  return { hex: applyPlotColor(rgbToHex(parsed), null, policy, role), alpha: role === 'ink' ? 1 : parsed.a };
}

// ─── Module-level singleton (mirror of _activePenTable / setPenTableSource) ────

let _activePrintColorPolicy: PrintColorPolicy | null = null;

/** Returns the active print policy, or `null` during normal interactive render. */
export function getPrintColorPolicy(): PrintColorPolicy | null {
  return _activePrintColorPolicy;
}

/** Activate a print policy for the duration of an offscreen print render. */
export function setPrintColorPolicy(policy: PrintColorPolicy): void {
  _activePrintColorPolicy = policy;
}

/** Clear the print policy (call in a `finally` after the print render). */
export function clearPrintColorPolicy(): void {
  _activePrintColorPolicy = null;
}
