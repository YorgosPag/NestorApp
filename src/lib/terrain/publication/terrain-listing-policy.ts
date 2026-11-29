/**
 * @fileoverview ⛰️ **Τι δημοσιεύει το έδαφος ΑΥΤΟΥ του ακινήτου** — ο ΕΝΑΣ κριτής της προβολής (ADR-920 §14.13).
 * @related constants/property-classification (`ownsItsGround` · `isLandProperty`) · lib/listings/listing-material
 *   (`terrainMaterial`) · services/listings/terrain.reader (εταιρεία) · lib/owner-property/owner-media-publication (φάκελος)
 * @module lib/terrain/publication/terrain-listing-policy
 *
 * 🔑 **Δύο ερωτήσεις, ΜΙΑ απάντηση**: «σηκώνει έδαφος;» (κατέχει το οικόπεδό του) και «σηκώνει ενδεικτικό όγκο;» (είναι
 * γη). Αν τις ρωτούσε χωριστά κάθε αναγνώστης, μια μέρα ο ένας θα ξεχνούσε τη δεύτερη — και ένα οικόπεδο με όγκο που
 * έγινε βίλα θα έδειχνε «χωράει να χτιστεί» πάνω σε υπάρχον σπίτι.
 *
 * 🔑 **Αποφασίζεται στην ΠΡΟΒΟΛΗ, όχι στην πηγή**: η πηγή του τοπογράφου μένει ίδια· αν αλλάξει το είδος, αλλάζει το υλικό
 * ⇒ αλλάζει η συνταγή του ραφιού (`terrainShelfRecipe`) ⇒ το ράφι ξαναψήνει μόνο του. Η πόρτα αρνείται επιπλέον νέο όγκο
 * σε μη-γη (`TERRAIN_ENVELOPE_LAND_ONLY`) — δύο ζώνες, η μία δεν εξαρτάται από την άλλη.
 */

import { isLandProperty, ownsItsGround } from '@/constants/property-classification';
import { terrainMaterial, type ListingMaterial } from '@/lib/listings/listing-material';

/**
 * **Το υλικό εδάφους για αυτό το είδος ακινήτου** — ή `null` όταν το ακίνητο δεν κατέχει το οικόπεδό του (κανένα έδαφος).
 *
 * @example
 * terrainMaterialFor('plot')       // → { kind: 'terrain', envelope: 'shown' }
 * terrainMaterialFor('villa')      // → { kind: 'terrain', envelope: 'withheld' }
 * terrainMaterialFor('apartment')  // → null
 */
export function terrainMaterialFor(propertyType: unknown): ListingMaterial | null {
  if (!ownsItsGround(propertyType)) return null;
  return terrainMaterial(isLandProperty(propertyType) ? 'shown' : 'withheld');
}
