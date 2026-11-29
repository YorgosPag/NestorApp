/**
 * @fileoverview Τα **props** της τεμπέλικης επιφάνειας του τοπογραφικού (ADR-920 §14.13 Φ3) — μόνο τύποι.
 * @related ./plot-plan-surfaces (το μητρώο) · ./ListingPlotPlans (το component)
 * @module components/listing-detail/plot-plan-surface-props
 *
 * ⚠️ **Γιατί χωριστό αρχείο**: ο γράφος της πύλης 3.34 μετρά και το `import type` ως ακμή. Αν το μητρώο εισήγαγε τον τύπο
 *   από το ίδιο το component, θα έσερνε την επιφάνεια (και τα κείμενά της) πίσω στη στατική κλειστότητα της σελίδας.
 */

import type { PublicListing } from '@/types/public-listing';

export interface ListingPlotPlansProps {
  readonly listing: PublicListing;
  /** Μέσα σε καρτέλα του προβολέα: την επικεφαλίδα τη λέει ήδη η καρτέλα — η ενότητα κρατά μόνο το `aria-label` της. */
  readonly embedded?: boolean;
}
