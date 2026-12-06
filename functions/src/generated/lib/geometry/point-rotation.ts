// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/lib/geometry/point-rotation.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:c7d4645006c839609412545d032c0de13ed73125aee2181d047d2b41858235a9

/**
 * =============================================================================
 * POINT ROTATION (SSoT) — περιστροφή σημείου/διανύσματος στο επίπεδο
 * =============================================================================
 *
 * Η **μία** υλοποίηση του πίνακα περιστροφής 2×2 πάνω σε σημείο ή διάνυσμα
 * (ADR-188-entity-rotation-system.md, «SSoT περιστροφής σημείου»):
 *
 *   x' = x·c − y·s (+ px)
 *   y' = x·s + y·c (+ py)
 *
 * όπου `c = cos θ`, `s = sin θ`, θετική γωνία = αριστερόστροφα.
 *
 * 🔑 **Η μονάδα ζει στο ΟΝΟΜΑ** (`…Rad` / `…Deg`, απόφαση ed §4(1)): ένας αριθμός γωνίας δεν
 * λέει μόνος του αν είναι μοίρες ή ακτίνια, και το λάθος δεν σκάει — απλώς στρίβει λάθος.
 *
 * 🔑 **Χωριστά από το `affine-2x3.ts`** (απόφαση ed §4(2)): εδώ ζει η περιστροφή **ενός σημείου**,
 * εκεί η σύνθεση μετασχηματισμών. Ένας κατασκευαστής πίνακα δεν χρειάζεται για να στρίψεις ένα σημείο.
 *
 * 🔑 **Η σειρά των πράξεων είναι μέρος του συμβολαίου**: οι σημερινοί βοηθοί του `dxf-viewer`
 * αναθέτουν εδώ και το golden (`utils/__tests__/point-rotation.golden.json`) απαιτεί **ίδια bits**.
 * Μην «απλοποιήσεις» το `(x·c − y·s) + px` σε άλλη σειρά.
 *
 * ⚠️ **ΜΗΝ προσθέσεις εισαγωγή εκτός από το `angle.ts`** (και τον τύπο σημείου). Καθαρή αριθμητική.
 *
 * @module lib/geometry/point-rotation
 */

import { degToRad } from './angle';
import type { PlanarPoint } from './planar-polygon';

/** Στρέφει το διάνυσμα `v` με ήδη υπολογισμένα `cos`/`sin` (αριστερόστροφα για θετικό `sin`). */
export function rotateVectorCS(v: PlanarPoint, cos: number, sin: number): PlanarPoint {
  return { x: v.x * cos - v.y * sin, y: v.x * sin + v.y * cos };
}

/** Στρέφει το διάνυσμα `v` γύρω από την αρχή κατά `angleRad` ακτίνια (αριστερόστροφα). */
export function rotateVectorRad(v: PlanarPoint, angleRad: number): PlanarPoint {
  return rotateVectorCS(v, Math.cos(angleRad), Math.sin(angleRad));
}

/** Στρέφει το διάνυσμα `v` γύρω από την αρχή κατά `angleDeg` μοίρες (αριστερόστροφα). */
export function rotateVectorDeg(v: PlanarPoint, angleDeg: number): PlanarPoint {
  return rotateVectorRad(v, degToRad(angleDeg));
}

/** Στρέφει το `point` γύρω από το `pivot` κατά `angleRad` ακτίνια (αριστερόστροφα). */
export function rotatePointAboutRad(point: PlanarPoint, pivot: PlanarPoint, angleRad: number): PlanarPoint {
  const r = rotateVectorRad({ x: point.x - pivot.x, y: point.y - pivot.y }, angleRad);
  return { x: r.x + pivot.x, y: r.y + pivot.y };
}

/** Στρέφει το `point` γύρω από το `pivot` κατά `angleDeg` μοίρες (αριστερόστροφα). */
export function rotatePointAboutDeg(point: PlanarPoint, pivot: PlanarPoint, angleDeg: number): PlanarPoint {
  return rotatePointAboutRad(point, pivot, degToRad(angleDeg));
}
