// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/subapps/dxf-viewer/text-engine/fonts/cad-font-registration.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:76f5e7d487f9cb60021cd2cc29519eadd5662376763a7156ffe425940b6658b2

/**
 * ADR-922 §5.1 — Εγγραφή των όψεων CAD στο `fontCache` από ΕΓΧΥΜΕΝΑ bytes (φορητό, καθαρό).
 *
 * Ο browser φέρνει τα bytes από το δίκτυο (`cad-font-preload` → `loadFont`)· ο server από τα
 * ενσωματωμένα αντίγραφα (`src/services/dxf-raster/cad-fonts/`). Το **τι** εγγράφεται (ο κατάλογος)
 * και το **πώς** (`registerFontBytes`) είναι ΕΔΩ, μία φορά· ο καλών δίνει μόνο το «πού βρίσκω τα bytes
 * του `url`». Έτσι ο server δεν ξέρει ούτε ονόματα όψεων ούτε την κρυφή μνήμη — ζητά ΕΝΑ σύμβολο.
 *
 * Καμία εξάρτηση από DOM / δίκτυο / store — προβάλλεται στα Cloud Functions (ADR-874).
 *
 * @module text-engine/fonts/cad-font-registration
 * @see cad-substitute-font-manifest.ts — ο κατάλογος
 */

import { CAD_SUBSTITUTE_FONTS } from './cad-substitute-font-manifest';
import { registerFontBytes } from './font-bytes';
import { fontCache } from './font-cache';

/** Τα bytes της όψης που δηλώνει ο κατάλογος με αυτό το `url` (π.χ. `/fonts/LiberationSans-Bold.ttf`). */
export type CadFontBytesSource = (url: string) => Promise<ArrayBuffer>;

/**
 * Εγγράφει κάθε όψη του καταλόγου που δεν είναι ήδη στην κρυφή μνήμη. Οποιαδήποτε αποτυχία
 * απορρίπτει — ο καλών αποφασίζει (ο server: αποτυχία απόδοσης, ποτέ εικόνα χωρίς κείμενα).
 * Επιστρέφει πόσες όψεις είναι διαθέσιμες μετά.
 */
export async function registerCadSubstituteFonts(bytesOf: CadFontBytesSource): Promise<number> {
  await Promise.all(CAD_SUBSTITUTE_FONTS.map(async (face) => {
    if (fontCache.has(face.cacheName)) return;
    registerFontBytes(face.cacheName, await bytesOf(face.url));
  }));
  return CAD_SUBSTITUTE_FONTS.length;
}
