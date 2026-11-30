// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/subapps/dxf-viewer/config/contrast-adaptation.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:b399c0a536587e338ac66179ecc584a976c66db08b00a24f8879ad861bda8e97

/**
 * **Προσαρμογή αντίθεσης προς ΡΗΤΗ επιφάνεια** — το καθαρό φύλλο (ADR-509 · ADR-909 Γ2.1).
 *
 * Η μαθηματική «φέρε αυτό το χρώμα στο κατώφλι απέναντι σε αυτή την επιφάνεια», χωρίς καμία γνώση για
 * οθόνη, θέμα ή εκτύπωση: η επιφάνεια είναι **πάντα όρισμα**. Εισάγει μόνο το `color-math`.
 *
 * ## Γιατί ξεχωριστό αρχείο (μεταφορά, όχι αντίγραφο)
 * Ζούσε στο `adaptive-entity-color.ts`, που εισάγει το `print-color-policy.ts`. Όταν η πολιτική εκτύπωσης
 * χρειάστηκε την ίδια συνάρτηση για το **δάπεδο αντίθεσης προς το χαρτί** (`PrintColorPolicy.minInkContrast`),
 * η εισαγωγή προς τα πίσω θα έκλεινε κύκλο. Δεύτερο σώμα του ίδιου κανόνα θα ήταν δίδυμο που αποκλίνει στην
 * πρώτη ρύθμιση — άρα το ΕΝΑ σώμα κατέβηκε εδώ, και οι δύο το ζητούν. Το `adaptive-entity-color.ts` το
 * επανεξάγει: κανένας παλιός καλών δεν άλλαξε.
 *
 * @see ./color-math.ts — contrastRatio / mixHex / parseHex
 * @see ./adaptive-entity-color.ts — οι πόρτες «οθόνη ή χαρτί» πάνω σε αυτό το φύλλο
 * @see ./print-color-policy.ts — `applyPlotColor`, δάπεδο αντίθεσης μελανιού
 */

import { contrastRatio, contrastRatioRgb, mixHex, parseHex, type Rgb } from './color-math';

// ============================================================================
// MAX-CONTRAST INK — το «άκρο», όχι η ελάχιστη ανάμειξη
// ============================================================================

/**
 * Οι **δύο** τιμές που μπορεί να πάρει ένα αυτόματο μελάνι. Λευκό ή μαύρο — τίποτε ενδιάμεσο:
 * είναι η σημασιολογία του **AutoCAD ACI 7** («white/black»), όχι μια προσαρμογή απόχρωσης.
 */
export type MaxContrastInk = '#ffffff' | '#000000';

/** Τα δύο άκρα, ως `Rgb` — ώστε η σύγκριση να μη χρειάζεται parsing σε κάθε κλήση. */
const WHITE_RGB: Rgb = { r: 255, g: 255, b: 255 };
const BLACK_RGB: Rgb = { r: 0, g: 0, b: 0 };

/**
 * 🔴 **Το άκρο μέγιστης αντίθεσης για ένα φόντο** — ο ΕΝΑΣ τύπος, πρώην γραμμένος **δύο φορές**.
 *
 * Ήταν αυτούσιος στο {@link adaptColorToBackground} («στόχος ανάμειξης») και στο
 * {@link computeAdaptedFillTint} («endpoint»). Δύο σώματα του ίδιου κανόνα είναι sibling clone
 * που το CHECK 3.28 (jscpd, token-based) πιάνει **ανεξάρτητα ονόματος** — και, χειρότερα, δύο
 * σημεία που θα αποκλίνουν στην πρώτη ρύθμιση.
 *
 * ## 🔴 ΓΙΑΤΙ ΡΩΤΑΕΙ ΤΗΝ ΑΝΤΙΘΕΣΗ ΚΑΙ ΔΕΝ ΣΥΓΚΡΙΝΕΙ ΜΕ ΚΑΤΩΦΛΙ ΦΩΤΕΙΝΟΤΗΤΑΣ
 * Μέχρι την 2026-08-04 η γραμμή ήταν `srgbRelativeLuminance(bg) < 0.5 ? λευκό : μαύρο` — το
 * διαισθητικό «μισό». Είναι **μετρήσιμα λάθος**, και το όνομα της {@link maxContrastInk} το
 * υπόσχεται ρητά: η αντίθεση με το λευκό είναι `1,05/(L+0,05)` και με το μαύρο `(L+0,05)/0,05`,
 * άρα ισοπαλία στο `L = √(1,05×0,05) − 0,05 ≈ **0,179**`, **όχι** στο 0,5. Σε ολόκληρη τη ζώνη
 * `0,179 < L < 0,5` το παλιό κατώφλι διάλεγε **λευκό ενώ το μαύρο έδινε περισσότερη αντίθεση**:
 *
 * ```
 *   φόντο #868686 (L≈0,238) → λευκό 3,64:1  ·  μαύρο 5,77:1   ⇒ έχανε 1,6×
 *   φόντο #808080 (L≈0,216) → λευκό 3,95:1  ·  μαύρο 5,32:1   ⇒ έχανε 1,3×
 * ```
 *
 * Κανένα από τα 9 προκαθορισμένα θέματα καμβά δεν πέφτει σε αυτή τη ζώνη (το πλησιέστερο,
 * `cinema4d #5b5b5b`, είναι στο `L≈0,105`) — γι' αυτό το ελάττωμα ήταν **αόρατο** μέχρι που το
 * μελάνι κελιού άρχισε να ρωτά και για **γεμίσματα κελιών**, που είναι αυθαίρετα χρώματα του
 * χρήστη και πέφτουν μέσα στη ζώνη συνέχεια — όπως και το `custom` φόντο καμβά.
 *
 * ⚠️ Το `0,179` **δεν γράφεται** ως σταθερά: θα ήταν τρίτη διατύπωση της ίδιας εξίσωσης δίπλα
 * στο {@link contrastRatioRgb} που την υλοποιεί ήδη. Ρωτάμε το SSoT και κρατάμε τον νικητή —
 * η συνάρτηση κάνει τότε **κυριολεκτικά** ό,τι λέει το όνομά της. Ισοπαλία ⇒ λευκό (αυθαίρετο,
 * αλλά ντετερμινιστικό· συμβαίνει σε ένα ακριβώς `L`).
 *
 * ⚠️ **Δεν είναι το ίδιο με το {@link adaptColorToBackground}, και η διαφορά είναι μετρημένη.**
 * Εκείνο κάνει binary-search της **ελάχιστης** ανάμειξης μέχρι να πιάσει το κατώφλι, ώστε να
 * κρατήσει την απόχρωση: `#111111` πάνω σε `#1d283a` με κατώφλι 4,5 του βγάζει `≈#8f8f8f` —
 * **γκρι**. Ένα αυτόματο μελάνι δεν έχει απόχρωση να διατηρήσει· *είναι* η αντίθεση, άρα πάει
 * στο άκρο. Το να επαναχρησιμοποιηθεί το άλλο «επειδή μοιάζει» δίνει γκρι αντί για λευκό.
 */
export function inkForBackgroundRgb(bg: Rgb): MaxContrastInk {
  return contrastRatioRgb(WHITE_RGB, bg) >= contrastRatioRgb(BLACK_RGB, bg)
    ? '#ffffff'
    : '#000000';
}

/**
 * Λευκό ή μαύρο — όποιο ξεχωρίζει από το `bgHex`. Καθαρή συνάρτηση: το φόντο είναι **όρισμα**,
 * ποτέ διαβασμένο μέσα (σε jsdom το `resolveDxfCanvasBackgroundHex()` επιστρέφει πάντα το σκούρο
 * default, οπότε ένας resolver που το ρωτούσε μόνος του θα δοκιμαζόταν **μόνο** στη μία
 * κατεύθυνση και θα ήταν πράσινος με σπασμένη την άλλη).
 *
 * **Άκυρο φόντο ⇒ `#000000`.** Δεν είναι αυθαίρετο: από τις δύο σιωπηλές αποτυχίες, το λευκό
 * κείμενο σε λευκό **χαρτί** φεύγει στον πελάτη και δεν αναιρείται, ενώ το μαύρο κείμενο σε
 * σκούρη **οθόνη** το βλέπει ο χρήστης αμέσως και δεν κοστίζει τίποτα. Αποτυγχάνουμε προς την
 * αναστρέψιμη πλευρά.
 */
export function maxContrastInk(bgHex: string): MaxContrastInk {
  const bg = parseHex(bgHex);
  return bg ? inkForBackgroundRgb(bg) : '#000000';
}

/**
 * Ελάχιστο WCAG contrast ratio οντότητας↔φόντου. 3.0 = WCAG AA «graphical objects»: αρκετά
 * ορατό χωρίς να ξεπλένει υπερβολικά τα κορεσμένα χρώματα (red `#FF0000`/blue `#0000FF` ≥ 3.0
 * → μένουν αυτούσια)· near-black `#2b2f36` (≈1.6) → προσαρμόζεται.
 */
export const MIN_ENTITY_CONTRAST = 3.0;

/**
 * Προσαρμόζει `colorHex` ώστε να έχει ≥ `minContrast` με το `bgHex`. Αυτούσιο αν ήδη επαρκεί.
 * Αλλιώς binary-search ελάχιστης ανάμειξης προς άσπρο/μαύρο (ανάλογα φωτεινότητα φόντου).
 */
export function adaptColorToBackground(
  colorHex: string,
  bgHex: string,
  minContrast: number = MIN_ENTITY_CONTRAST,
): string {
  const c = parseHex(colorHex);
  const bg = parseHex(bgHex);
  if (!c || !bg) return colorHex;
  if (contrastRatio(colorHex, bgHex) >= minContrast) return colorHex;

  // Στόχος ανάμειξης = το αντίθετο άκρο φωτεινότητας του φόντου — ο ΕΝΑΣ κανόνας.
  const target = inkForBackgroundRgb(bg);
  // Mid-gray φόντο: ακόμη κι ο στόχος δεν φτάνει το κατώφλι → καλύτερη δυνατή προσέγγιση.
  if (contrastRatio(target, bgHex) < minContrast) return target;

  // Μονότονη αύξηση contrast καθώς το `t` πάει προς τον στόχο → binary-search ελάχιστου `t`.
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    if (contrastRatio(mixHex(colorHex, target, mid), bgHex) >= minContrast) hi = mid;
    else lo = mid;
  }
  return mixHex(colorHex, target, hi);
}

const _cache = new Map<string, string>();

/**
 * 🔴 **Η ΙΔΙΑ προσαρμογή, με την επιφάνεια ως ΡΗΤΟ ΟΡΙΣΜΑ** — ADR-739 §38.11.
 *
 * Ήταν το σώμα της {@link adaptEntityColorForCanvas} και δεν άλλαξε ούτε γραμμή: το κλειδί του
 * memo περιείχε **ήδη** το φόντο (`χρώμα|φόντο|κατώφλι`), οπότε η μόνη διαφορά των δύο εισόδων
 * είναι **ποιος απαντά «ποια επιφάνεια»**. Μία μνήμη, δύο πόρτες — ακριβώς το σχήμα
 * `resolveDxfCanvasBackgroundHex()` (οθόνη) vs `liveTableSurfaceHex()` (οθόνη **ή χαρτί**).
 *
 * ## 🔴 Γιατί δεν αρκούσε η {@link adaptEntityColorForCanvas} για τον πίνακα
 * Εκείνη ρωτά **μόνη της** το ζωντανό CSS. Η raster **εκτύπωση** όμως ξαναχρησιμοποιεί το
 * παραγωγικό pipeline πάνω σε **διάφανο** offscreen καμβά, ενώ το `getComputedStyle` του `:root`
 * εξακολουθεί να λέει «σκούρο» ⇒ ένα πλέγμα που ρωτούσε εκείνη θα ζωγραφιζόταν **λευκό σε λευκό
 * χαρτί**: η γραμμική εκδοχή ακριβώς του ελαττώματος που το §38 έκλεισε για το κείμενο.
 * Ο μόνος τρόπος να μην ξανασυμβεί είναι η επιφάνεια να **μη μπορεί** να μαντευτεί από μέσα.
 */
export function adaptColorForSurface(
  colorHex: string,
  surfaceHex: string,
  minContrast: number = MIN_ENTITY_CONTRAST,
): string {
  const key = `${colorHex}|${surfaceHex}|${minContrast}`;
  const hit = _cache.get(key);
  if (hit !== undefined) return hit;
  const out = adaptColorToBackground(colorHex, surfaceHex, minContrast);
  _cache.set(key, out);
  return out;
}

/** Test hook — καθαρίζει τη μνήμη του {@link adaptColorForSurface}. */
export function _clearSurfaceAdaptationCache(): void {
  _cache.clear();
}
