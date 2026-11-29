// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/lib/color/paper-ink.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:a24d386dc096f3d965e5eb3635721c5acec2774805f02c306762c5e6f6fcd8f9

/**
 * @fileoverview **Επιβιώνει αυτό το χρώμα ως μελάνι σε ανοιχτό χαρτί;** — ο ΕΝΑΣ κανόνας (ADR-909 · ADR-922 §3.10).
 * @module lib/color/paper-ink
 *
 * Το ACI 7 είναι η «λευκή/μαύρη πένα» του AutoCAD: λευκή σε σκούρο model space, **μαύρη στο χαρτί** (plot). Κάθε
 * σχεδόν λευκό μελάνι σε ανοιχτό χαρτί είναι αόρατο ⇒ τυπώνεται μαύρο. Ο κανόνας ζούσε μόνο στην πολιτική εκτύπωσης
 * (`print-color-policy`)· η μικρογραφία DXF του server έβαζε το `#ffffff` του layer αυτούσιο πάνω σε `#f8f9fa` και
 * έβγαινε **σχεδόν άδεια** (μετρημένο 2026-11-29, 1ος Όροφος). Τώρα τον ρωτούν και οι δύο — εκτυπωτής και rasterizer.
 *
 * ⚠️ Φορητό: προβάλλεται αυτούσιο στα Functions (ADR-874) ⇒ **μόνο** σχετικές εισαγωγές προβεβλημένων modules.
 */

import { parseHex, type Rgb } from './hex-parse';

/** Το μελάνι που παίρνει ό,τι δεν θα φαινόταν στο χαρτί. */
export const PAPER_BLACK_INK = '#000000';

/** Πάνω από αυτό το επίπεδο ανά κανάλι (0..1) ένα χρώμα θεωρείται «λευκό» μελάνι. */
const NEAR_WHITE_THRESHOLD = 0.92;

/** AutoCAD ACI 7 = λευκή/μαύρη πένα — στο χαρτί πάντα μαύρο μελάνι. */
const ACI_WHITE = 7;

/** Όλα τα κανάλια πάνω από το κατώφλι του «σχεδόν λευκού». */
export function isNearWhite(rgb: Rgb): boolean {
  const t = NEAR_WHITE_THRESHOLD * 255;
  return rgb.r >= t && rgb.g >= t && rgb.b >= t;
}

/**
 * `false` για ό,τι ισοπεδώνεται σε μαύρο ως μελάνι: το ACI 7 και τα σχεδόν λευκά. Άκυρο/άγνωστο χρώμα ⇒ `false`
 * (δεν υπάρχει χρώμα να κρατηθεί).
 */
export function survivesAsInk(colorHex: string, colorAci: number | null = null): boolean {
  if (colorAci === ACI_WHITE) return false;
  const rgb = parseHex(colorHex);
  return rgb !== null && !isNearWhite(rgb);
}

/** Το μελάνι στο χαρτί: το χρώμα αυτούσιο αν επιβιώνει, αλλιώς {@link PAPER_BLACK_INK}. */
export function inkOnPaper(colorHex: string, colorAci: number | null = null): string {
  return survivesAsInk(colorHex, colorAci) ? colorHex : PAPER_BLACK_INK;
}
