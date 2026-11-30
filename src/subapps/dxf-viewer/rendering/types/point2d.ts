/**
 * ADR-922 §5.1 — Το βασικό 2D σημείο, σε ΦΥΛΛΟ χωρίς καμία εισαγωγή.
 *
 * Ζούσε μέσα στο `Types.ts`, που εισάγει (ως τύπους) λαβές και σχήματα ρυθμίσεων — δηλαδή
 * **814 αρχεία** κλείσιμο τύπων για ένα `{ x, y }`. Ο πυρήνας κειμένου που προβάλλεται στα
 * Cloud Functions (ADR-874, CHECK 3.93) δεν μπορεί να τα κουβαλήσει. Το `Types.ts` το
 * επανεξάγει, άρα κάθε υπάρχων καταναλωτής μένει ανέγγιχτος — μία δήλωση, όχι δύο.
 *
 * @see docs/CENTRALIZED_SYSTEMS.md - Coordinate Systems
 * @example
 * // Χρησιμοποίησε CoordinateTransforms για μετατροπές
 * const screenPoint = CoordinateTransforms.worldToScreen(worldPoint, transform, viewport);
 *
 * @module rendering/types/point2d
 */
export interface Point2D {
  x: number;
  y: number;
}
