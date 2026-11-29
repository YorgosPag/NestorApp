/**
 * @fileoverview ⛰️ **ΜΙΑ ΓΡΑΜΜΗ ΠΟΥ ΔΗΜΟΣΙΕΥΕΙ ΕΔΑΦΟΣ** — ο τύπος και ο φρουρός του (ADR-920 Β3β).
 * @related ADR-920 §12 · ADR-845 Φ4.2 · services/upload/utils/public-shelf-kinds · ./public-shelf-video-kind
 * @module services/upload/utils/public-shelf-terrain-kind
 *
 * 🔑 Ίδια συνταγή με το `public-shelf-video-kind`: εδώ **μόνο τύποι** και ο φρουρός· η ίδια η γραμμή
 * (`LISTING_TERRAIN_SHELF`) μένει στο `public-shelf-kinds`, γιατί μοιράζεται ρίζα και φρουρό ταυτότητας με τις
 * φωτογραφίες (τιμές εκείνου του αρχείου) — αλλιώς κύκλος αρχικοποίησης (CHECK 3.80).
 */

import type { ListingMaterial, TerrainEnvelopeDisclosure } from '@/lib/listings/listing-material';

import { shelfRecipe, type TerrainShelfEncoding } from './public-shelf-encoding';
import type { PublicShelfKind } from './public-shelf-kinds';

/** Ένα έδαφος δημοσιεύεται ως **ένα** αρχείο: ούτε πλάτη, ούτε πλαισίωμα, ούτε σημείο εστίασης. */
export interface TerrainShelfKind<M> extends PublicShelfKind<M> {
  readonly encoding: TerrainShelfEncoding;
  /**
   * **Δημοσιεύεται ο ενδεικτικός όγκος;** *(ADR-920 §14.13)* — η απόφαση που κουβαλά το υλικό. Ίδιος ρόλος με το
   * `framingOf` της γραμμής εικόνων: ό,τι αλλάζει τα bytes αλλάζει και τη **συνταγή** (`terrainShelfRecipe`).
   */
  readonly envelopeOf: (material: M) => TerrainEnvelopeDisclosure;
}

/**
 * **Η απόφαση για τον όγκο ενός υλικού αγγελίας** *(ADR-920 §14.13)* — την έχει ήδη πάρει ο κριτής της προβολής
 * (`terrainMaterialFor`). Υλικό που δεν είναι έδαφος δεν φτάνει ποτέ στη γραμμή εδάφους· αν φτάσει, ο όγκος **κρύβεται**
 * (η ασφαλής πλευρά).
 */
export function listingTerrainEnvelopeOf(material: ListingMaterial): TerrainEnvelopeDisclosure {
  return material.kind === 'terrain' ? material.envelope : 'withheld';
}

/**
 * **Η συνταγή ενός εδάφους** *(ADR-920 §14.13)* — η ΜΙΑ συμβολοσειρά για το ράφι **και** τη δρομολόγηση
 * (`listing-shelf-routing`). `withheld` ⇒ πρόσφυμα `-nv`: το έδαφος χωρίς όγκο είναι **άλλα** bytes, και ένα αποθηκευμένο
 * ψήσιμο με όγκο δεν πρέπει ποτέ να ξαναχρησιμοποιηθεί για σπίτι.
 *
 * 🔑 `shown` ⇒ **η ίδια** συνταγή με πριν: τα οικόπεδα που είναι ήδη στο ράφι δεν ξαναψήνονται χωρίς λόγο.
 */
export function terrainShelfRecipe(encoding: TerrainShelfEncoding, envelope: TerrainEnvelopeDisclosure): string {
  const base = shelfRecipe(encoding);
  return envelope === 'withheld' ? `${base}-nv` : base;
}

/** **Δημοσιεύει αυτή η γραμμή έδαφος;** — καταφατικό κατηγόρημα, ποτέ άρνηση των άλλων (μάθημα Φ4.1). */
export function isTerrainShelfKind<M>(kind: PublicShelfKind<M>): kind is TerrainShelfKind<M> {
  return kind.encoding.kind === 'terrain';
}
