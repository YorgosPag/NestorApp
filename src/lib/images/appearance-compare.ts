/**
 * @fileoverview **«Φαίνονται ίδιες;»** — σύγκριση όψης δύο εικόνων πάνω σε μικρά δείγματα RGB (ADR-951 §4.3/§4.4).
 * @module lib/images/appearance-compare
 *
 * ⛔ **ΚΑΘΑΡΟ MODULE** — μόνο αριθμοί· το δείγμα το παράγει ο server (`server/images/appearance-sample`).
 *
 * 🔑 **Με χρώμα, όχι perceptual hash**: το dHash/pHash δουλεύει σε αποχρώσεις του γκρι ⇒ ένα λογότυπο που άλλαξε **μόνο
 *    χρώμα** θα έβγαινε «ίδιο». Εδώ μετρά η απόλυτη διαφορά ανά κανάλι, σε δείγμα πάνω σε λευκό χαρτί (όπως το PDF).
 * 🔑 Τα κατώφλια είναι **μετρημένα** στην παραγωγή (ADR-951 §4.3): λογότυπο ↔ εικόνα επαφής ίδιας όψης = μέση διαφορά
 *    0,2 στα 255 και 0 από 4096 pixel > 40· έλεγχος της μεθόδου, λογότυπο ↔ καθρέφτης του = 18,6 και 434 από 4096.
 *    Τα κατώφλια (2 και 0,1%) κάθονται μία τάξη μεγέθους πάνω από το «ίδιο» και κάτω από το «άλλο».
 * 🔑 Η απάντηση είναι **ένδειξη** για τον άνθρωπο, ποτέ απόφαση: καμία επιλογή του δεν αγνοείται σιωπηλά.
 */

/** Η πλευρά του τετράγωνου δείγματος, σε pixel. */
export const APPEARANCE_SAMPLE_EDGE = 64;

/** Διαφορά καναλιού πάνω από την οποία ένα pixel μετρά ως «άλλο». */
export const APPEARANCE_PIXEL_OUTLIER = 40;

/** Ανώτατη μέση διαφορά καναλιού (0–255) για «ίδια όψη». */
export const APPEARANCE_SAME_MEAN_MAX = 2;

/** Ανώτατο ποσοστό pixel «άλλο» για «ίδια όψη». */
export const APPEARANCE_SAME_OUTLIER_SHARE_MAX = 0.001;

/** Ανοχή στην αναλογία πλευρών — άλλη αναλογία ⇒ άλλη όψη στη σελίδα, όσο κι αν μοιάζει το δείγμα. */
export const APPEARANCE_ASPECT_TOLERANCE = 0.02;

const RGB = 3;

/** Δείγμα RGB (χωρίς alpha, ήδη πάνω σε λευκό), `edge × edge`, και η αναλογία πλευρών του πρωτοτύπου. */
export interface AppearanceSample {
  readonly rgb: Uint8Array;
  readonly edge: number;
  /** πλάτος / ύψος του πρωτοτύπου, μετά τον προσανατολισμό. */
  readonly aspect: number;
}

export interface AppearanceComparison {
  /** Μέση απόλυτη διαφορά καναλιού, 0–255. */
  readonly meanDiff: number;
  /** Ποσοστό pixel με διαφορά καναλιού > `APPEARANCE_PIXEL_OUTLIER`, 0–1. */
  readonly outlierShare: number;
  readonly aspectMatches: boolean;
  readonly same: boolean;
}

function isWellFormed(sample: AppearanceSample): boolean {
  return sample.edge > 0 && sample.rgb.length === sample.edge * sample.edge * RGB && sample.aspect > 0;
}

/** Μέση διαφορά καναλιού και ποσοστό pixel «άλλο» — για δείγματα ίδιου μεγέθους. */
function pixelDistance(a: Uint8Array, b: Uint8Array): { readonly meanDiff: number; readonly outlierShare: number } {
  let total = 0;
  let outliers = 0;
  for (let offset = 0; offset < a.length; offset += RGB) {
    let worst = 0;
    for (let channel = 0; channel < RGB; channel += 1) {
      const diff = Math.abs(a[offset + channel] - b[offset + channel]);
      total += diff;
      if (diff > worst) worst = diff;
    }
    if (worst > APPEARANCE_PIXEL_OUTLIER) outliers += 1;
  }
  return { meanDiff: total / a.length, outlierShare: outliers / (a.length / RGB) };
}

/** Σύγκριση δύο δειγμάτων. Άκυρα ή ασύμβατα δείγματα ⇒ **ποτέ** «ίδια» (καμία ένδειξη χωρίς απόδειξη). */
export function compareAppearance(a: AppearanceSample, b: AppearanceSample): AppearanceComparison {
  if (!isWellFormed(a) || !isWellFormed(b) || a.edge !== b.edge) {
    return { meanDiff: Number.POSITIVE_INFINITY, outlierShare: 1, aspectMatches: false, same: false };
  }
  const aspectMatches = Math.abs(a.aspect - b.aspect) / Math.max(a.aspect, b.aspect) <= APPEARANCE_ASPECT_TOLERANCE;
  const { meanDiff, outlierShare } = pixelDistance(a.rgb, b.rgb);
  const same = aspectMatches && meanDiff <= APPEARANCE_SAME_MEAN_MAX && outlierShare <= APPEARANCE_SAME_OUTLIER_SHARE_MAX;
  return { meanDiff, outlierShare, aspectMatches, same };
}
