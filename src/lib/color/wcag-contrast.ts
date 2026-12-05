/**
 * @fileoverview **WCAG 2.2 §1.4.3 — η ΜΙΑ αριθμητική αντίθεσης κειμένου του κώδικα παραγωγής.**
 * @module lib/color/wcag-contrast
 *
 * Καταναλωτές: ο κριτής του ήρωα (`lib/landing/hero-legibility`, ADR-881 §4.5) και ο έλεγχος αντίθεσης κειμένου
 * του προελέγχου βίντεο (`lib/media/video-composer/preflight/text-contrast`, ADR-957 §3.18). Χτίζεται πάνω στο
 * EOTF του `srgb-transfer` (ΕΝΑ primitive, ΜΙΑ σταθερά `0.04045` — δες το σχόλιο-φρουρό εκεί).
 *
 * ⚖️ **ΖΕΥΓΟΣ node ↔ runtime (δηλωμένο, ADR-957 §3.18 · ADR-770):** η ίδια αριθμητική ζει και στο
 * `scripts/lib/contrast/wcag-contrast.js` — οι πύλες 3.38/3.40/3.45 τρέχουν με σκέτο node και δεν εισάγουν TS, και ο
 * κώδικας παραγωγής δεν εισάγει από `scripts/`. Η άγκυρα `__tests__/wcag-contrast-parity.test.ts` τις ρωτά τα ίδια
 * σε πλέγμα· αλλάζει η μία χωρίς την άλλη ⇒ κόκκινο. Τα όρια του `grade()` του script ΕΙΝΑΙ το {@link WCAG_CONTRAST}.
 *
 * Pure — zero DOM/React.
 */

import type { Rgb } from './hex-parse';
import { srgbToLinearUnit } from './srgb-transfer';

/** WCAG 1.4.3 (AA): μεγάλο κείμενο 3:1 · κανονικό 4,5:1. Το ΕΝΑ μητρώο κατωφλίων του src. */
export const WCAG_CONTRAST = { large: 3, normal: 4.5 } as const;

/**
 * WCAG 2.2 «large scale» κείμενο: ≥ 18pt, ή ≥ 14pt έντονο (βάρος ≥ 700). Σε CSS px (1pt = 96/72 px): 24 · 18,67.
 */
export const WCAG_LARGE_TEXT = { pt: 18, boldPt: 14, boldWeight: 700 } as const;

/** CSS: 1in = 96px = 72pt. */
export const CSS_PX_PER_PT = 96 / 72;

/** Πόσο κείμενο συγχωρεί η κρίση «χειρότερου μέρους»: το χειρότερο 5% — όχι ο μέσος όρος, που κρύβει την κηλίδα. */
export const WORST_FRACTION = 0.05;

/** Σχετική φωτεινότητα sRGB (WCAG 2.2), κανάλια 0..255. */
export function relativeLuminance({ r, g, b }: Rgb): number {
  return 0.2126 * srgbToLinearUnit(r / 255) + 0.7152 * srgbToLinearUnit(g / 255) + 0.0722 * srgbToLinearUnit(b / 255);
}

/** `(max + 0,05) / (min + 0,05)` — συμμετρικό, εύρος 1..21. */
export function luminanceContrast(la: number, lb: number): number {
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** Αντίθεση δύο αδιαφανών χρωμάτων. */
export function contrastRatio(a: Rgb, b: Rgb): number {
  return luminanceContrast(relativeLuminance(a), relativeLuminance(b));
}

/**
 * `fg` με άλφα `alpha` πάνω σε αδιαφανές `bg`, όπως το ζωγραφίζει ο browser (σύνθεση σε sRGB, 8-bit κανάλια).
 * Το WCAG δεν ορίζει κανόνα για ημιδιαφανές κείμενο· μετράμε ό,τι πράγματι φαίνεται.
 */
export function compositeOver(fg: Rgb, bg: Rgb, alpha: number): Rgb {
  const mix = (f: number, b: number) => Math.round(f * alpha + b * (1 - alpha));
  return { r: mix(fg.r, bg.r), g: mix(fg.g, bg.g), b: mix(fg.b, bg.b) };
}

export type ContrastVerdict = 'pass' | 'large-only' | 'fail';

/** Κρίση για ΚΑΝΟΝΙΚΟ κείμενο: περνά · μόνο για μεγάλο · αποτυγχάνει. */
export function contrastVerdict(ratio: number): ContrastVerdict {
  if (ratio >= WCAG_CONTRAST.normal) return 'pass';
  return ratio >= WCAG_CONTRAST.large ? 'large-only' : 'fail';
}

/**
 * Ο λόγος που ΜΟΝΟ το χειρότερο `fraction` των δειγμάτων πέφτει κάτω του. Ταξινόμηση αύξουσα, δείκτης
 * `n − 1 − ⌊(1 − fraction)·n⌋` — ο ΙΔΙΟΣ δείκτης που ο ήρωας έπαιρνε στη φωτεινότητα (`⌊0,95·n⌋` από τα σκοτεινά),
 * ώστε η μετακόμιση να δίνει ίδιους αριθμούς (ο λόγος είναι φθίνων ως προς τη φωτεινότητα του φόντου).
 * Κενό ⇒ `+∞` (δεν υπάρχει τίποτα να διαβαστεί πάνω σε τίποτα).
 */
export function worstPercentile(ratios: readonly number[], fraction: number = WORST_FRACTION): number {
  const n = ratios.length;
  if (n === 0) return Number.POSITIVE_INFINITY;
  const sorted = [...ratios].sort((a, b) => a - b);
  return sorted[Math.max(0, n - 1 - Math.floor((1 - fraction) * n))];
}
