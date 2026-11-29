/**
 * @fileoverview **ΤΙ ΣΧΕΔΙΟ ΕΙΝΑΙ ΑΥΤΟ;** — το λεξιλόγιο των σχεδίων της δημόσιας αγγελίας (ADR-920 §14.13 Φ3).
 * @module lib/listings/listing-drawing-kind
 * @related lib/property-dossier/dossier-drawing-kind (ο κριτής του φακέλου) · lib/listings/listing-material (το υλικό)
 *
 * 🔑 **Δύο είδη, όπως το πρότυπο της αγοράς**: RESO Data Dictionary `Media.ImageOf` ξεχωρίζει `Floor Plan` από `Plat Map`·
 * το Rightmove δείχνει τις κατόψεις σε δική τους θέση και το σχέδιο οικοπέδου χωριστά. Πριν από αυτό, το τοπογραφικό
 * έφευγε ως κάτοψη και η σελίδα έγραφε «Κάτοψη 2» — ακόμη και σε οικόπεδο.
 *
 * ⚠️ **`null` = «δεν ρωτήθηκε»**, ποτέ «κάτοψη»: παλιό αποθηκευμένο έγγραφο (κρίκος 31) ή παλιό μέσο ιδιώτη χωρίς φάκελο.
 * Η **παρουσίαση** το δείχνει όπως πριν (στις κατόψεις — {@link presentedDrawingKindOf}), αλλά τα δεδομένα δεν ψεύδονται.
 *
 * Καθαρό module (χωρίς SDK): το διαβάζει και η δημόσια σελίδα στον browser.
 */

import { isLandProperty, ownsItsGround } from '@/constants/property-classification';
import { isPubliclyPresentable } from '@/lib/property/attribute-provenance';
import type { ListingFloorplan, PublicListing } from '@/types/public-listing';

/** `floor-plan` = RESO `Floor Plan` · `plot-plan` = RESO `Plat Map` (τοπογραφικό διάγραμμα). Η σειρά = σειρά παρουσίασης. */
export const LISTING_DRAWING_KINDS = ['floor-plan', 'plot-plan'] as const;

export type ListingDrawingKind = (typeof LISTING_DRAWING_KINDS)[number];

/** **Η αποθηκευμένη τιμή, αν είναι έγκυρη** — αλλιώς `null` (σκουπίδι ή απουσία ⇒ «δεν ρωτήθηκε», καμία μαντεψιά). */
export function readStoredDrawingKind(raw: unknown): ListingDrawingKind | null {
  return LISTING_DRAWING_KINDS.find((kind) => kind === raw) ?? null;
}

/**
 * **Σε ποια ομάδα φαίνεται** — το `null` πάει στις κατόψεις, όπως φαινόταν πάντα (καμία αλλαγή για τα παλιά έγγραφα).
 * Ο ΕΝΑΣ κανόνας για ομαδοποίηση, αρίθμηση και πληρότητα.
 */
export function presentedDrawingKindOf(drawing: ListingDrawingKind | null): ListingDrawingKind {
  return drawing ?? 'floor-plan';
}

/**
 * 🏆 **Τα σχέδια ενός είδους που ΠΑΡΟΥΣΙΑΖΟΝΤΑΙ** — ο ΕΝΑΣ επιλογέας για καρτέλες, σκηνή, σελίδα, αρίθμηση «Κάτοψη N»
 * και σημεία λήψης. Κρατά τη σειρά του `floorplans`, και ο κριτής του ADR-842 Α7 (`isPubliclyPresentable`) μένει ένας.
 */
export function presentedDrawingsOf(
  listing: Pick<PublicListing, 'floorplans'>,
  kind: ListingDrawingKind,
): readonly ListingFloorplan[] {
  return listing.floorplans.filter((floorplan) => isPresentedDrawing(floorplan, kind));
}

/**
 * **Ποια σχέδια ανεβάζει ο άνθρωπος γι' αυτό το ακίνητο** (ADR-920 §14.13 Φ3) — ένα κουμπί ανά σχέδιο, με τη σειρά τους.
 * γη ⇒ μόνο τοπογραφικό (δεν έχει κάτοψη) · κτίσμα που κατέχει το οικόπεδό του (βίλα · μονοκατοικία) ⇒ κάτοψη **και**
 * τοπογραφικό · όλα τα άλλα (διαμέρισμα · άγνωστο) ⇒ κάτοψη. Ίδιοι κριτές με την αλυσίδα εδάφους, κανένας τρίτος.
 */
export function uploadableDrawingsOf(type: unknown): readonly ListingDrawingKind[] {
  if (isLandProperty(type)) return ['plot-plan'];
  return ownsItsGround(type) ? LISTING_DRAWING_KINDS : ['floor-plan'];
}

/** Το κριτήριο του {@link presentedDrawingsOf} για ΕΝΑ σχέδιο — για όποιον χρειάζεται και τον δείκτη του (σημεία λήψης). */
export function isPresentedDrawing(floorplan: ListingFloorplan, kind: ListingDrawingKind): boolean {
  return isPubliclyPresentable(floorplan) && presentedDrawingKindOf(floorplan.value.drawing ?? null) === kind;
}
