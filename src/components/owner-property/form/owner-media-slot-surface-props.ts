/**
 * @fileoverview Τα **props** της τεμπέλικης θέσης «Ανάγλυφο» στα «Μέσα αγγελίας» (ADR-866 §2.15 Φ2) — μόνο τύποι.
 * @related ./owner-media-slot-surfaces (το μητρώο) · ./OwnerTerrainMediaSlotBody (το σώμα)
 * @module components/owner-property/form/owner-media-slot-surface-props
 *
 * ⚠️ **Γιατί χωριστό αρχείο**: ο γράφος της πύλης 3.34 μετρά και το `import type` ως ακμή· αν το μητρώο εισήγαγε τον τύπο
 *   από το σώμα, θα έσερνε όλη τη ροή ανάγλυφου (`objective-value` · `terrain-survey` · `listing-detail`) στο slice της
 *   σελίδας αγγελίας. Οι δύο τύποι εδώ τους εισάγει ήδη στατικά το `OwnerListingMediaSlots` — καμία νέα ακμή.
 */

import type { PublicListingLookup } from '@/services/realtime/hooks/public-listings-source';
import type { OwnerProperty } from '@/types/owner-property';

export interface OwnerTerrainMediaSlotProps {
  readonly property: OwnerProperty;
  /** Η δημόσια αγγελία, ζωντανά — από τη σελίδα (μία ανάγνωση, `usePublicListing`). */
  readonly publicListing: PublicListingLookup;
}

/**
 * Τα props του **σώματος**: ό,τι παίρνει το πλαίσιο + η ετικέτα «Όπως το βλέπει ο αγοραστής», ήδη μεταφρασμένη.
 * 🔑 Το λεξιλόγιο της σελίδας (`property-market`) μένει στο πλαίσιο: αν το μιλούσε το σώμα, η επιφάνεια θα το περίμενε
 *   ως δικό της ζεύγος απογραφής (CHECK 3.34) για ένα namespace που η σελίδα έχει ήδη.
 */
export interface OwnerTerrainMediaSlotBodyProps extends OwnerTerrainMediaSlotProps {
  readonly buyerViewLabel: string;
}
