/**
 * device-pixels — η ΜΙΑ ανάγνωση του `devicePixelRatio` και η ΜΙΑ μετατροπή CSS px → pixel συσκευής
 * (ADR-117 · ADR-549 Φ8). Ανυψώθηκαν από το `subapps/dxf-viewer/systems/cursor/utils.ts`, που τα
 * ξαναεξάγει αμετάβλητα για τους υπάρχοντες importers του.
 *
 * @module lib/cursor/device-pixels
 */

/** Ο τρέχων λόγος pixel συσκευής· 1 χωρίς `window` (SSR) ή με μηδενική/απούσα τιμή. */
export function getDevicePixelRatio(): number {
  return typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
}

/**
 * CSS px → pixel συσκευής, στρογγυλεμένα (μέγεθος backing store καμβά, μέγεθος ράστερ δείκτη).
 *
 * @param cssPixels τιμή σε CSS px
 * @param dpr λόγος pixel συσκευής (προεπιλογή: ο τρέχων)
 */
export function toDevicePixels(cssPixels: number, dpr?: number): number {
  const ratio = dpr ?? getDevicePixelRatio();
  return Math.round(cssPixels * ratio);
}
