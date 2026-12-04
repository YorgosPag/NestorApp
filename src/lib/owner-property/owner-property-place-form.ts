/**
 * @fileoverview **Αλλαγή του κειμένου θέσης → τι παύει να ισχύει** (ADR-960 Φ3 · ADR-777 §25.6).
 * @module lib/owner-property/owner-property-place-form
 * @related `components/owner-property/form/OwnerPropertyPlaceField.tsx` (ο άνθρωπος πληκτρολογεί) ·
 *   `./listing-intake-merge.ts` (ο άνθρωπος αποδέχεται πρόταση)
 *
 * 🔑 **Ένας κανόνας, όλοι οι γραφείς.** Το σημείο, η ακρίβεια και η δηλωμένη περιοχή ανήκουν στο **προηγούμενο**
 * κείμενο· μόλις αλλάξει το κείμενο, παύουν να είναι αλήθεια. Ο κανόνας ζούσε μέσα στο `onChange` του πεδίου, άρα
 * ένα `setValue('placeQuery')` από αλλού (η αποδοχή πρότασης) θα κρατούσε σημείο που ανήκει σε άλλη διεύθυνση.
 *
 * ⚠️ Το `placeRef` (δεσμός σε κτίριο) **δεν** σβήνεται — όπως και πριν· είναι δήλωση ανεξάρτητη από το κείμενο.
 */

import type { OwnerPropertyFormValues } from './owner-property-form-values';

/** Τα πεδία που ανήκουν στο κείμενο που τα έλυσε — σβήνονται (`null`) όταν εκείνο αλλάξει. */
export const PLACE_QUERY_BOUND_FIELDS = ['placePoint', 'placeAccuracy', 'placeAreaId'] as const satisfies readonly (
  keyof OwnerPropertyFormValues
)[];

/** Αλλάζει το κείμενο θέσης σε `nextQuery` κάτι που πρέπει να σβηστεί; Ίδιο κείμενο ή κανένα σημείο ⇒ όχι. */
export function placeQueryInvalidates(
  current: Pick<OwnerPropertyFormValues, 'placeQuery' | 'placePoint'>,
  nextQuery: string,
): boolean {
  return nextQuery !== current.placeQuery && current.placePoint !== null;
}
