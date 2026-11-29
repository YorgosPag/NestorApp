/**
 * @fileoverview **ΤΟ `alt` ΚΑΙ Η ΟΡΑΤΗ ΣΗΜΕΙΩΣΗ ΤΟΥ ΤΟΠΟΓΡΑΦΙΚΟΥ** — «τι σχέδιο είναι, τίνος υλικό;», ανά προέλευση της αγγελίας.
 * @related ADR-920 §14.13 Φ3 · ADR-907 §10.6 (ο ίδιος λόγος, μετρημένος) · lib/listings/listing-video-keys ·
 *   lib/listings/listing-authorship (`LISTING_MATERIAL_KEYS`) · components/listing-detail/ListingPlotPlans
 * @module lib/listings/listing-plot-plan-keys
 *
 * 🔴 **ΓΙΑΤΙ ΔΕΝ ΕΙΝΑΙ ΠΕΔΙΑ ΤΟΥ `LISTING_MATERIAL_KEYS`, ΟΠΩΣ ΤΟ `floorplanAlt` — ΜΕΤΡΗΜΕΝΟ, ΟΧΙ ΥΦΟΣ.** Η πρώτη γραφή τα
 * έβαλε εκεί. Η σελίδα `/listing/[id]/floorplan` διαβάζει `LISTING_MATERIAL_KEYS[…].floorplanNote` με υπολογισμένο δείκτη,
 * άρα ο τεμαχιστής i18n της χρεώνει **όλα** τα φύλλα `listing-detail` του πίνακα: το slice της πήγε **1411 → 1926 bytes**
 * (ταβάνι 1502, CHECK 3.34) — ακριβώς +515, τα τέσσερα κείμενα του τοπογραφικού που η σελίδα **δεν** δείχνει ποτέ (ζουν
 * πίσω από όριο, στο `ListingPlotPlans`). Ίδια θεραπεία με το `videoNote`: **όριο, όχι μεγαλύτερος αριθμός**.
 *
 * 🔑 **Ο παρονομαστής μένει ο ίδιος** — `Record<ListingAuthorship, …>`: νέα κλάση γνώσης **σπάει τη μεταγλώττιση εδώ**
 * μέχρι να απαντηθεί «πώς λέγεται στον άνθρωπο;». Μόνο ο **τόπος** χωρίζει, όχι το ιδίωμα.
 *
 * ⚠️ Το `alt` **ταξιδεύει ως τιμή** στο δημοσιευμένο `floorplans[].value.altKey` (το γράφει η προβολή του διακομιστή)· η
 * `note` δεν αποθηκεύεται πουθενά. Εισαγωγείς: η προβολή (διακομιστής) και το φύλλο του τοπογραφικού — **καμία** σελίδα.
 */

import type { ListingAuthorship } from '@/types/public-listing';

export interface ListingPlotPlanKeys {
  /** Το `alt` του σχεδίου — «Τοπογραφικό διάγραμμα — υλικό …», ποτέ «Κάτοψη» (η κλάση του Ο-18). */
  readonly alt: string;
  /** Η ορατή σημείωση κάτω από τα τοπογραφικά — «Το τοπογραφικό είναι υλικό …», όχι «Η κάτοψη …». */
  readonly note: string;
}

/** Με πρόθεμα namespace: τα κλειδιά ταξιδεύουν ως τιμές και καταλήγουν αυτούσια σε `t()`. */
export const LISTING_PLOT_PLAN_KEYS: Readonly<Record<ListingAuthorship, ListingPlotPlanKeys>> = {
  'owner-declared': {
    alt: 'listing-detail:plotPlan.alt.ownerDeclared',
    note: 'listing-detail:plotPlan.note.ownerDeclared',
  },
  agency: {
    alt: 'listing-detail:plotPlan.alt.agency',
    note: 'listing-detail:plotPlan.note.agency',
  },
} as const;
