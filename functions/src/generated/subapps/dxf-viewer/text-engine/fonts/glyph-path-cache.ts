// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/subapps/dxf-viewer/text-engine/fonts/glyph-path-cache.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:ed469f4e62aa59007534162a55e284008c2a4496f1bcdfa249e96fd34dcd3f95

/**
 * GlyphPathCache — zoom-stable Path2D cache for glyph runs (ADR-530).
 *
 * The `glyph-renderer` comment notes its Path2D objects are "cached by the
 * caller (text-renderer)" — this module is that cache. Paths are built ONCE per
 * (fontName, text) at a fixed reference em size; the renderer applies the
 * zoom-dependent scale via `ctx.scale()` at draw time, so paths are NOT rebuilt
 * as the user zooms (only the bitmap cache rebuild pays the build cost, never
 * the 60Hz hover/overlay path — ADR-040).
 *
 * @module text-engine/fonts/glyph-path-cache
 */

import type { Font } from 'opentype.js';
import { stringToPath2D, measureText, type TextMetrics } from './glyph-renderer';

/** Reference em size every cached path is built at. Draw scale = screenHeight / this. */
export const GLYPH_REFERENCE_SIZE = 100;

export interface GlyphRun {
  /**
   * Path2D laid out at baseline y=0, left edge x=0, at GLYPH_REFERENCE_SIZE.
   *
   * ADR-922 §5.1 — χτίζεται **στην πρώτη ανάγνωση** και απομνημονεύεται στο ίδιο αντικείμενο.
   * Η μέτρηση (`measureTextAdvanceWorld`, άτλαντας 3D) χρειάζεται **μόνο** `metrics`· η διάταξη
   * τρέχει πλέον και στον server, όπου `Path2D` δεν υπάρχει. Ο ζωγράφος πληρώνει ακριβώς ό,τι
   * πλήρωνε (μία κατασκευή ανά run)· ο μετρητής δεν πληρώνει πια κατασκευή που δεν διαβάζει.
   */
  readonly path: Path2D;
  /** Metrics at GLYPH_REFERENCE_SIZE (width/ascent/descent), scaled at draw time. */
  readonly metrics: TextMetrics;
}

const cache = new Map<string, GlyphRun>();

function keyFor(fontName: string, text: string, tracking: number): string {
  // NUL separator can never appear in a font name or rendered string.
  // `tracking` (AutoCAD `\T`) is part of the layout, so it participates in the key.
  // ⚠️ Ο διαχωριστής είναι NUL, γραμμένος ως `\u0000` και ΟΧΙ ως ωμό byte (ADR-806).
  // Η επιλογή του NUL είναι σωστή: δεν μπορεί να εμφανιστεί σε όνομα γραμματοσειράς
  // ούτε σε κείμενο, άρα δύο διαφορετικές είσοδοι δεν δίνουν ΠΟΤΕ το ίδιο κλειδί.
  // Ωμό όμως, το git χαρακτηρίζει το αρχείο **binary**: μηδέν diff, μηδέν review —
  // και το `grep` το χάνει σιωπηλά.
  return `${fontName}\u0000${tracking}\u0000${text}`;
}

/**
 * Return the cached glyph run for (fontName, text, tracking), building it on first use.
 * `fontName` must uniquely identify `font` (use the FontCache name). `tracking` (AutoCAD `\T`,
 * default 1 = normal) is baked into the path + metrics so measure ≡ paint; every caller that
 * omits it keeps the original kerned run byte-for-byte.
 */
export function getGlyphRun(font: Font, fontName: string, text: string, tracking = 1): GlyphRun {
  const key = keyFor(fontName, text, tracking);
  const hit = cache.get(key);
  if (hit) return remember(hit, text);

  const run = createGlyphRun(font, text, tracking);
  cache.set(key, run);
  return remember(run, text);
}

/**
 * Ένα run με **lazy, memoized** `path` (ADR-922 §5.1). Ίδιο αντικείμενο στο cache, ίδιο κλειδί,
 * ίδια κατασκευή `stringToPath2D` με τα ίδια ορίσματα — μόνο η **στιγμή** της μετακινείται, από
 * τη δημιουργία στην πρώτη ανάγνωση. ADR-040/530: η καυτή διαδρομή ζωγραφίσματος βλέπει το
 * ίδιο `Path2D` σε κάθε καρέ, όπως πριν.
 */
function createGlyphRun(font: Font, text: string, tracking: number): GlyphRun {
  let path: Path2D | undefined;
  return {
    get path(): Path2D {
      if (path === undefined) path = stringToPath2D(font, text, 0, 0, GLYPH_REFERENCE_SIZE, tracking);
      return path;
    },
    metrics: measureText(font, text, GLYPH_REFERENCE_SIZE, tracking),
  };
}

/** Clear the glyph-path cache (e.g. when a new font replaces a cached name). */
export function clearGlyphPathCache(): void {
  cache.clear();
}

// ─────────────────────────────────────────────────────────────────────────────
// ΑΝΤΙΣΤΡΟΦΟ ΕΥΡΕΤΗΡΙΟ ΓΛΥΦΩΝ — test-only (ADR-799 Φάση 3)
// ─────────────────────────────────────────────────────────────────────────────
/**
 * 🔴 **ΤΟ ΠΡΟΒΛΗΜΑ: ΜΟΛΙΣ ΦΟΡΤΩΘΕΙ ΟΨΗ, ΤΟ ΖΩΓΡΑΦΙΣΜΕΝΟ ΚΕΙΜΕΝΟ ΓΙΝΕΤΑΙ ΑΔΙΑΒΑΣΤΟ.**
 *
 * Χωρίς όψη, ο ζωγράφος καλεί `ctx.fillText(text, …)` και ο καταγραφέας των δοκιμών βλέπει
 * τη συμβολοσειρά. **Με** όψη, καλεί `paintTextRun` → `ctx.fill(run.path)` — και το
 * {@link GlyphRun} κρατά **μόνο** `path` + `metrics`, **καμία συμβολοσειρά**. Άρα ο
 * καταγραφέας βλέπει ένα ανώνυμο γέμισμα διαδρομής.
 *
 * ⚠️ **Μετρημένο 2026-08-25: ΟΚΤΩ σουίτες κρίνουν ζωγραφισμένο κείμενο μέσω του καταγραφέα**,
 * και **όλες** τυφλώνονται ακριβώς στη διαμόρφωση που έχει η **παραγωγή** (όπου η όψη είναι
 * πάντα φορτωμένη). Το πράσινό τους ήταν δήλωση για διαδρομή που ο χρήστης δεν βλέπει.
 *
 * 🔑 **ΓΙΑΤΙ ΕΔΩ ΚΑΙ ΟΧΙ ΣΤΟΝ ΚΑΤΑΓΡΑΦΕΑ**: η κρυφή μνήμη είναι το **μόνο** σημείο που ξέρει
 * ταυτόχρονα τη διαδρομή **και** το κείμενο (το κλειδί της είναι `όνομα ⟂ tracking ⟂ κείμενο`).
 * Ένας καταγραφέας που εισήγαγε την κρυφή μνήμη θα έσερνε ολόκληρο τον glyph pipeline σε κάθε
 * σουίτα που τον χρησιμοποιεί — **ακριβώς** το ελάττωμα που μόλις διορθώθηκε στο
 * `census-setup.js`, όπου ένα πρόωρο `require` νικούσε τα `jest.mock` τριών σουιτών.
 *
 * ⚠️ **ΜΗΔΕΝ ΚΟΣΤΟΣ ΟΤΑΝ ΕΙΝΑΙ ΚΛΕΙΣΤΟ** (ADR-040): χωρίς ευρετήριο η καυτή διαδρομή πληρώνει
 * **έναν έλεγχο `null`** — ίδιο συμβόλαιο με το `__installAdvanceCensus` του `text-advance.ts`.
 * Κανένας κώδικας παραγωγής δεν το ανοίγει.
 */
let runTextIndex: WeakMap<object, string> | null = null;

/** Test-only: άνοιξε/κλείσε το ευρετήριο. `false` = κλειστό (η προεπιλογή, πάντα, στην παραγωγή). */
export function __installGlyphRunIndex(on: boolean): void {
  runTextIndex = on ? new WeakMap<object, string>() : null;
}

/** Test-only: το κείμενο που παρήγαγε αυτή τη διαδρομή, ή `undefined` αν δεν είναι glyph run. */
export function __glyphRunText(path: object | undefined): string | undefined {
  if (!runTextIndex || !path) return undefined;
  return runTextIndex.get(path);
}

/**
 * ⚠️ Καλείται **και στο cache hit**: το ευρετήριο μπορεί να ανοίξει **αφού** έχει ήδη χτιστεί
 * ένα run (π.χ. σε προηγούμενη σουίτα του ίδιου αρχείου). Ένα ευρετήριο που γεμίζει μόνο σε
 * αστοχία θα ήταν σιωπηλά ελλιπές — και η σιωπηλή έλλειψη είναι το σφάλμα που κλείνει εδώ.
 */
function remember(run: GlyphRun, text: string): GlyphRun {
  if (runTextIndex) runTextIndex.set(run.path as unknown as object, text);
  return run;
}
