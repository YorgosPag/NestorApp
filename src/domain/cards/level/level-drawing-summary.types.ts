/**
 * @fileoverview Το ΣΥΜΒΟΛΑΙΟ της κάρτας επιπέδου: τι ξέρει για το σχέδιο ενός επιπέδου (ADR-462 §6 · ADR-922 §3.10).
 *
 * Ζει στο domain της κάρτας — τον **καταναλωτή** — και όχι στο dxf-viewer: η εξάρτηση πάει subapp → domain (Clean
 * Architecture · Bazel visibility), ώστε η δημόσια επιφάνεια του dxf-viewer να μη μεγαλώνει (ADR-796, CHECK 3.62).
 * Η **κρίση** «ποια κατάσταση» μένει μία φορά στο subapp (`resolveLevelDrawingSummary`)· εδώ μόνο ο τύπος.
 *
 * @module domain/cards/level/level-drawing-summary.types
 */

/** Οι τέσσερις καταστάσεις της κάρτας (+ «συνδεδεμένο» όταν ο server δεν δίνει αριθμό). */
export type LevelDrawingSummary =
  | { readonly kind: 'loading' }
  | { readonly kind: 'count'; readonly count: number; readonly source: 'live' | 'stored' }
  | { readonly kind: 'linked' }
  | { readonly kind: 'empty' };
