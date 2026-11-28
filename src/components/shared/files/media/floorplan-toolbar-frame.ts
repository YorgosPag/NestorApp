/**
 * @fileoverview Το **πλαίσιο** της γραμμής εργαλείων της κάτοψης — μία δήλωση για τη γραμμή **και** την όψη αναμονής
 * (ADR-954 §4 · ADR-912 §12.17).
 * @module components/shared/files/media/floorplan-toolbar-frame
 *
 * 🔑 **Γιατί χωριστό, ελαφρύ module.** Η όψη αναμονής (`FloorplanGalleryPending`) ζωγραφίζεται **πριν** φτάσει το
 *   chunk του θεατή και πρέπει να κρατά **ακριβώς** τη θέση της γραμμής, αλλιώς η σελίδα πηδά όταν φτάσει ο θεατής
 *   (layout shift). Δεν μπορεί να εισαγάγει το `FloorplanGalleryToolbar` (θα ξανάφερνε τον θεατή στο πρώτο καρέ)·
 *   άρα κατώφλι και κλάσεις ζουν εδώ και τα ζητούν και οι δύο. Καμία εισαγωγή — επίτηδες.
 */

/** Κάτω από αυτό το πλάτος **της γραμμής** (rem) τα εργαλεία γίνονται μία σειρά + «⋯». */
export const FLOORPLAN_TOOLBAR_COMPACT_BELOW_REM = 40;

/** Οι κλάσεις του πλαισίου της γραμμής (περίγραμμα · φόντο · εσωτερικό περιθώριο) ανά μορφή. */
export function floorplanToolbarFrameClass(compact: boolean): string {
  return [
    'flex items-center justify-between gap-1 border-b bg-background/95 p-1 backdrop-blur supports-[backdrop-filter]:bg-background/60',
    compact ? 'flex-nowrap' : 'flex-wrap gap-y-1 sm:p-2',
  ].join(' ');
}

/**
 * Το ύψος **μιας** σειράς εργαλείων: κάθε κουμπί της γραμμής είναι `h-9` (`FloorplanGalleryToolbar`). Η όψη αναμονής
 * κρατά μία σειρά — η ευρεία μορφή αναδιπλώνεται σε δεύτερη μόνο όταν δεν χωρά, κάτι που δεν είναι γνωστό πριν
 * φτάσουν τα εργαλεία.
 */
export const FLOORPLAN_TOOLBAR_ROW_CLASS = 'h-9';
