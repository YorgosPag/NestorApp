/**
 * ADR-922 §5.1 — Οι σταθερές της κλίμακας σχεδίου (παρονομαστής: 100 → 1:100), σε ΦΥΛΛΟ.
 *
 * Ζούσαν στο `bim-render-settings-types.ts` (που εισάγει όψεις, κλάδους, οπτικά στυλ)· ο server
 * τις χρειάζεται για το πλαίσιο μεγέθους του κειμένου στη μικρογραφία (`resolveTextHeightIn`), και
 * τρέχει και στα Cloud Functions (ADR-874). Το παλιό αρχείο τις επανεξάγει — μία δήλωση.
 *
 * @module config/drawing-scale-defaults
 */
export const DEFAULT_DRAWING_SCALE = 100;
export const DRAWING_SCALE_MIN = 1;
export const DRAWING_SCALE_MAX = 10000;
