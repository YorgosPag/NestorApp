// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/lib/geometry/angle.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:cb926e92efded38f111f9bd39911c2200ce469bcc27467d0de4996e0a5fdcea4

/**
 * =============================================================================
 * ANGLE MATH (SSoT) — καθαρή, ΧΩΡΙΣ καμία εισαγωγή
 * =============================================================================
 *
 * Η **μία** πηγή για μετατροπή και περιτύλιξη γωνιών (ADR-067 · ADR-068 · ADR-077 · ADR-134,
 * `.ssot-registry.json` → `normalize-angle-deg`).
 *
 * 🔑 **Γιατί ζει εδώ και όχι στο `dxf-viewer`** (ADR-884 §4.8): ζούσε στο
 * `rendering/entities/shared/geometry-angle-utils.ts`, που εισάγει `geometry-rendering-utils`
 * ⇒ `color-config`, `useTextPreviewStyle`, `types/entities`. Ο θεατής περιήγησης τρέχει στη
 * **δημόσια** αγγελία (ADR-884 Α2) και χρειάζεται **μόνο** την αριθμητική — όχι τον κόσμο
 * της απόδοσης DXF. Τα αρχεία του subapp **επανεξάγουν** από εδώ, ώστε οι 41 εισαγωγείς τους
 * να μένουν αμετάβλητοι και η δήλωση να είναι **μία**.
 *
 * ⚠️ **ΜΗΝ προσθέσεις εισαγωγή εδώ.** Η αξία του αρχείου είναι ότι δεν σέρνει τίποτα.
 *
 * @module lib/geometry/angle
 */

/** Πλήρης κύκλος σε ακτίνια (2π) — ADR-077. */
export const TAU = Math.PI * 2;

/** Μοίρες → ακτίνια: `rad = deg * DEGREES_TO_RADIANS` — ADR-067. */
export const DEGREES_TO_RADIANS = Math.PI / 180;

/** Ακτίνια → μοίρες: `deg = rad * RADIANS_TO_DEGREES` — ADR-067. */
export const RADIANS_TO_DEGREES = 180 / Math.PI;

/** Ορθή γωνία σε ακτίνια (π/2) — ADR-103. */
export const RIGHT_ANGLE = Math.PI / 2;

/**
 * Ανοχή ισότητας δύο γωνιών, σε ακτίνια (ADR-962 Δ6). Ίδιο μέγεθος με το OCCT `Precision::Angular()`
 * («the recommended precision value when checking the equality of two angles (given in radians)»).
 *
 * 🔑 Υπάρχει για να μη συγκρίνεται **παραγόμενο** double με `===`: δύο παραγωγοί του ίδιου μεγέθους
 * με διαφορετική σειρά πράξεων διαφέρουν στο τελευταίο bit, και το `===` το βλέπει ως αλλαγή.
 */
export const ANGULAR_TOLERANCE_RAD = 1e-12;

/** Μοίρες → ακτίνια — ADR-067. */
export function degToRad(degrees: number): number {
  return degrees * DEGREES_TO_RADIANS;
}

/** Ακτίνια → μοίρες — ADR-067. */
export function radToDeg(radians: number): number {
  return radians * RADIANS_TO_DEGREES;
}

/**
 * Είναι δύο γωνίες σε μοίρες **ίσες**, μέσα στο {@link ANGULAR_TOLERANCE_RAD}; (ADR-962 Δ6)
 * Η διαφορά συγκρίνεται κατά τη **σύντομη** φορά, άρα `anglesEqualDeg(359.9999999999999, 0)` → `true`.
 * Μη πεπερασμένη είσοδος → `false`.
 */
export function anglesEqualDeg(a: number, b: number): boolean {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return Math.abs(normalizeAngleDiff(degToRad(a - b))) <= ANGULAR_TOLERANCE_RAD;
}

/**
 * Διαφορά γωνίας στο `(-π, π]` — η **σύντομη** φορά από τη μία γωνία στην άλλη (ADR-134).
 * `> 0` αριστερόστροφα, `< 0` δεξιόστροφα· το `-π` απεικονίζεται στο `π`.
 *
 * @example normalizeAngleDiff(3 * Math.PI) // → π
 */
export function normalizeAngleDiff(angleDiff: number): number {
  let diff = angleDiff;
  while (diff > Math.PI) diff -= TAU;
  while (diff <= -Math.PI) diff += TAU;
  return diff;
}

/** Γωνία σε ακτίνια στο `[0, 2π)`, για οποιαδήποτε είσοδο (ADR-068). */
export function normalizeAngleRad(radians: number): number {
  let normalized = radians % TAU;
  if (normalized < 0) normalized += TAU;
  return normalized;
}

/**
 * Γωνία σε μοίρες στο `[0, 360)`, για οποιαδήποτε είσοδο (ADR-068).
 *
 * @example normalizeAngleDeg(-90) // → 270 · normalizeAngleDeg(450) // → 90
 */
export function normalizeAngleDeg(degrees: number): number {
  let normalized = degrees % 360;
  if (normalized < 0) normalized += 360;
  return normalized;
}

/**
 * Γωνία σε μοίρες στο `(-180, 180]` — το εύρος που **δείχνει** ένας επεξεργαστής (Figma `rotation`, ADR-957 §3.30):
 * το `-180` απεικονίζεται στο `180`, όπως το {@link normalizeAngleDiff} κάνει με το `-π`. Μη πεπερασμένη είσοδος
 * επιστρέφεται ως έχει (`NaN`) — την κρίνει ο καλών.
 *
 * @example normalizeAngleDegSigned(270) // → -90 · normalizeAngleDegSigned(-180) // → 180 · normalizeAngleDegSigned(540) // → 180
 */
export function normalizeAngleDegSigned(degrees: number): number {
  const wrapped = normalizeAngleDeg(degrees);
  return wrapped > 180 ? wrapped - 360 : wrapped === 0 ? 0 : wrapped;
}

/**
 * Κούμπωμα γωνίας στο πλησιέστερο πολλαπλάσιο του `stepDeg`, **μόνο** αν απέχει έως `toleranceDeg` (μαγνήτης)·
 * `toleranceDeg = Infinity` ⇒ πάντα (βήμα). Αποτέλεσμα στο `(-180, 180]` ({@link normalizeAngleDegSigned}). Μη
 * θετικό ή μη πεπερασμένο βήμα ⇒ μόνο κανονικοποίηση. Το `snapped` λέει αν κούμπωσε.
 *
 * 🔑 ADR-957 §3.30 Π6: η γενική πράξη· η πολιτική (ποιο βήμα, ποια ανοχή) ανήκει στον καλούντα. Το
 *   `AngleUtils.snapAngleToStep` του dxf-viewer κάνει την ίδια ερώτηση πίσω από το σύνορο του subapp (CHECK 3.62)
 *   — υποψήφιο για ενοποίηση, δεν αγγίχθηκε.
 *
 * @example snapAngleDeg(88, 90, 3) // → { deg: 90, snapped: true } · snapAngleDeg(-172, 15, Infinity) // → { deg: -165, … }
 */
export function snapAngleDeg(
  degrees: number,
  stepDeg: number,
  toleranceDeg: number,
): { readonly deg: number; readonly snapped: boolean } {
  if (!(stepDeg > 0) || !Number.isFinite(stepDeg)) return { deg: normalizeAngleDegSigned(degrees), snapped: false };
  const nearest = Math.round(degrees / stepDeg) * stepDeg;
  if (Math.abs(degrees - nearest) > toleranceDeg) return { deg: normalizeAngleDegSigned(degrees), snapped: false };
  return { deg: normalizeAngleDegSigned(nearest), snapped: true };
}

/**
 * Γωνία κειμένου που **δεν διαβάζεται ποτέ ανάποδα** (ADR-112 — AutoCAD/Revit/MicroStation): πάνω από 90° κατά μέτρο
 * στρίβει κατά π. Είσοδος από `atan2`, δηλαδή στο `(-π, π]`.
 *
 * 🔑 Μετακόμισε από το `dxf-viewer/.../geometry-angle-utils.ts` (ADR-920 Β4.8): οι ετικέτες ισοϋψών του χάρτη εδάφους
 * της αγγελίας κάνουν την ίδια ερώτηση και δεν επιτρέπεται να εισάγουν από το subapp (CHECK 3.62).
 *
 * Ακριβώς ±90° **δεν** στρίβει (κατακόρυφο κείμενο μένει ως έχει).
 *
 * @example normalizeTextAngle(Math.PI) // → 2π (≡ 0) · normalizeTextAngle(-3 * Math.PI / 4) // → π/4
 */
export function normalizeTextAngle(angle: number): number {
  if (Math.abs(angle) > RIGHT_ANGLE) {
    return angle + Math.PI;
  }
  return angle;
}

/** Ο κυκλικός μέσος όρος γωνιών — η κατεύθυνση **και** πόσο συμφωνούν. */
export interface CircularMean {
  /** Η μέση κατεύθυνση, `[0, 2π)`. */
  readonly meanRad: number;
  /**
   * Το μήκος του μέσου διανύσματος, `[0, 1]`: `1` = όλες ίδιες, `0` = καμία προτίμηση. Η κυκλική τυπική
   * απόκλιση είναι `√(−2·ln R)` — δες {@link circularSpreadRad}.
   */
  readonly resultant: number;
}

/**
 * **Ο κυκλικός μέσος** (ADR-897 Φ5.2) — μέσος όρος **μοναδιαίων διανυσμάτων**, ποτέ των αριθμών: ο αριθμητικός
 * μέσος των 350° και 10° είναι 180°, δηλαδή η **αντίθετη** κατεύθυνση. `null` για κενή είσοδο ή όταν οι γωνίες
 * αλληλοαναιρούνται (ο μέσος δεν ορίζεται — ποτέ επινοημένη κατεύθυνση).
 */
export function circularMeanRad(angles: readonly number[]): CircularMean | null {
  if (angles.length === 0) return null;
  let sin = 0;
  let cos = 0;
  for (const angle of angles) { sin += Math.sin(angle); cos += Math.cos(angle); }
  const resultant = Math.hypot(sin, cos) / angles.length;
  if (resultant < 1e-9) return null;
  return { meanRad: normalizeAngleRad(Math.atan2(sin, cos)), resultant };
}

/** Η κυκλική τυπική απόκλιση από το μήκος του μέσου διανύσματος (Mardia & Jupp) — σε ακτίνια. */
export function circularSpreadRad(resultant: number): number {
  return Math.sqrt(-2 * Math.log(Math.min(1, Math.max(resultant, 1e-12))));
}
