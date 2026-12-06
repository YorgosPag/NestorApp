/**
 * raster-cursor — **ο ΕΝΑΣ ρασταροποιητής δεικτών υλικού** της εφαρμογής (ADR-549 Φ8 · ADR-957 §3.30).
 *
 * Ένας δείκτης που ζωγραφίζουμε εμείς φτάνει στην οθόνη μόνο ως τιμή CSS
 * `cursor: url(<PNG>) hotX hotY, <λέξη-κλειδί>`. Τρεις παγίδες, γραμμένες ΜΙΑ φορά εδώ:
 *
 * 1. **PNG, ΟΧΙ SVG** — ο Chrome απορρίπτει SVG data-URL δείκτες (επαληθευμένο 2026-06-29): πέφτει ΟΛΗ η
 *    δήλωση και νικά η κλάση του στοιχείου. Μόνο PNG data-URL δουλεύει σε όλους τους browsers.
 * 2. **Όριο 32 pixel συσκευής** — Windows/Chrome απορρίπτουν σιωπηλά μεγαλύτερο δείκτη. Το μέγεθος CSS
 *    συρρικνώνεται ώστε το φυσικό να μένει κάτω από το όριο σε ΚΑΘΕ dpr· η ρασταροποίηση γίνεται στο φυσικό
 *    μέγεθος μέσω `image-set(… Nx)` ώστε να μένει ευκρινές.
 * 3. **Σημείο ενέργειας σε dpr < 1** (ADR-549 Φ8, 2026-07-04) — δηλώνεται σε ΕΜΦΑΝΙΖΟΜΕΝΑ CSS px: με
 *    `image-set` το ράστερ δείχνεται στο `cssSize`, με σκέτο `url()` 1:1 στο `devicePx`. Αλλιώς, σε σελίδα
 *    στο 80%, το σημείο ενέργειας φεύγει από το κέντρο.
 *
 * Ο καλών δίνει ΜΟΝΟ το μελάνι (`draw`) και τον μετασχηματισμό του: άλλοι ζωγραφίζουν σε CSS px
 * (`ctx.scale`), άλλοι σε pixel συσκευής (ευκρινείς ράβδοι). Κοινός επιβεβλημένος μετασχηματισμός θα
 * ακύρωνε το ένα από τα δύο.
 *
 * Ο καλών ξαναζητά την τιμή όταν αλλάζει το dpr (δες `subscribeDevicePixelRatio` στο dxf).
 *
 * @module lib/cursor/raster-cursor
 */

import { getDevicePixelRatio, toDevicePixels } from './device-pixels';

/**
 * Μέγιστη πλευρά δείκτη σε **pixel συσκευής**. Πάνω από αυτό, Windows/Chrome απορρίπτουν σιωπηλά τη
 * δήλωση `cursor` (επαληθευμένο σε browser, ADR-549 Φ8).
 */
export const MAX_CURSOR_DEVICE_PX = 32;

/** Τι ζητά ο καλών από τον ρασταροποιητή. */
export interface RasterCursorSpec {
  /** Ζητούμενη πλευρά σε CSS px· συρρικνώνεται ώστε το φυσικό μέγεθος να μένει ≤ {@link MAX_CURSOR_DEVICE_PX}. */
  readonly requestedCssPx: number;
  /** Μικρότερη πλευρά CSS που ζωγραφίζεται ποτέ (κρατά το σχήμα αναγνωρίσιμο σε ακραίο dpr). */
  readonly minCssPx: number;
  /** Λέξη-κλειδί CSS που εμφανίζεται αν ο browser αγνοήσει την εικόνα — και χωρίς canvas (SSR / test). */
  readonly fallback: string;
}

/** Το μελάνι: ζωγραφίζει σε canvas `devicePx × devicePx`· το `cssSize` είναι το ίδιο τετράγωνο σε CSS px. */
export type RasterCursorInk = (
  ctx: CanvasRenderingContext2D,
  cssSize: number,
  devicePx: number,
  dpr: number,
) => void;

/**
 * Χτίζει τιμή CSS `cursor`: PNG με σημείο ενέργειας στο **κέντρο** της εικόνας, συν τη λέξη-κλειδί
 * εφεδρείας — που υπάρχει ΠΑΝΤΑ στην τιμή. Χωρίς canvas επιστρέφει σκέτη την εφεδρεία.
 */
export function rasterizeCursorValue(spec: RasterCursorSpec, draw: RasterCursorInk): string {
  const { requestedCssPx, minCssPx, fallback } = spec;
  if (typeof document === 'undefined') return fallback;

  const dpr = getDevicePixelRatio();
  const maxCssForDevice = MAX_CURSOR_DEVICE_PX / dpr;
  const cssSize = Math.max(minCssPx, Math.min(requestedCssPx, maxCssForDevice));
  const devicePx = Math.min(toDevicePixels(cssSize, dpr), MAX_CURSOR_DEVICE_PX);

  const canvas = document.createElement('canvas');
  canvas.width = devicePx;
  canvas.height = devicePx;
  const ctx = canvas.getContext('2d');
  if (!ctx) return fallback;

  draw(ctx, cssSize, devicePx, dpr);

  const dataUrl = canvas.toDataURL('image/png');
  // Παγίδα 3 της κεφαλίδας: το σημείο ενέργειας σε ΕΜΦΑΝΙΖΟΜΕΝΑ CSS px.
  const emittedCssSize = dpr > 1 ? cssSize : devicePx;
  const hot = Math.round(emittedCssSize / 2);

  return dpr > 1
    ? `image-set(url("${dataUrl}") ${dpr}x) ${hot} ${hot}, ${fallback}`
    : `url("${dataUrl}") ${hot} ${hot}, ${fallback}`;
}
