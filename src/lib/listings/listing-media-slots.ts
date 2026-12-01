/**
 * @fileoverview **ΟΙ ΘΕΣΕΙΣ ΜΕΣΩΝ ΤΗΣ ΑΓΓΕΛΙΑΣ** — ποιες ισχύουν για ένα ακίνητο, τι βλέπει ήδη ο αγοραστής σε καθεμία,
 * και τι είδους είσοδο δέχεται (ADR-866 §2.15 Φ1 · ADR-920 §14.14).
 * @related lib/listings/listing-drawing-kind (σχέδια) · lib/listings/listing-spatial-media (ανάγλυφο · περιήγηση) ·
 *   constants/property-classification (`ownsItsGround`) · components/owner-property/improve/improve-sections (καταναλωτής)
 * @module lib/listings/listing-media-slots
 *
 * 🔑 **ΕΝΑΣ καταχωρητής, τρεις καταναλωτές** — η φόρμα («Μέσα αγγελίας»), το «Τι λείπει» και η «Βελτίωσε» ρωτούν
 * **εδώ** «τι λείπει από τα μέσα αυτής της αγγελίας». Πρότυπο: Rightmove Plus, **ένα** βήμα «Media» με δική του θέση για
 * κάθε είδος (φωτογραφίες · κατόψεις · περιηγήσεις). Η σειρά του {@link LISTING_MEDIA_SLOT_IDS} = σειρά της οθόνης.
 *
 * 🔑 **Κανένας νέος κριτής.** Κάθε θέση ρωτά τον **υπάρχοντα**: `uploadableDrawingsOf` (σχέδια ανά κλάση) · `ownsItsGround`
 * (ανάγλυφο) · `presentedDrawingsOf` / `presentableTerrain` / `hasListedTour` (ό,τι φτάνει στον αγοραστή, κριτής Α7 του
 * ADR-842). Αν ένας από αυτούς αλλάξει, αλλάζει και εδώ — μία απάντηση.
 *
 * 🔑 **Κατάσταση από τη ΔΗΜΟΣΙΑ αγγελία**, όχι από το «ανέβηκε κάτι»: θέση με αρχείο που δεν δημοσιεύεται λέει «κενή».
 * ⚠️ **«Δεν ξέρω» ≠ «λείπει»** (ίδιο δόγμα με το `ownerCompletionSubject`): χωρίς δημοσιευμένη αγγελία η κατάσταση είναι
 * `unpublished`, ποτέ `empty`.
 *
 * ⚠️ **Καμία αντιστοίχιση σε πεδίο πληρότητας εδώ** (`FieldKey`, ADR-287): αν το ανάγλυφο γίνει πεδίο της μηχανής,
 * αλλάζουν βάρη και παρονομαστές και για το γραφείο — απόφαση της Φ4, όχι παρενέργεια της Φ1.
 *
 * **Layering**: καθαρό module (χωρίς React/SDK) — το διαβάζουν ιδιώτης τώρα και γραφείο στη Φ6.
 */

import { ownsItsGround } from '@/constants/property-classification';
import type { PublicListingLookup } from '@/services/realtime/hooks/public-listings-source';
import type { PublicListing } from '@/types/public-listing';

import { presentedDrawingsOf, uploadableDrawingsOf, type ListingDrawingKind } from './listing-drawing-kind';
import { hasListedTour, presentableTerrain } from './listing-spatial-media';

/** Η σειρά = η σειρά της οθόνης: φωτογραφίες → κατόψεις → τοπογραφικό → ανάγλυφο → περιήγηση 360°. */
export const LISTING_MEDIA_SLOT_IDS = ['photos', 'floorPlan', 'plotPlan', 'terrain', 'tour360'] as const;
export type ListingMediaSlotId = (typeof LISTING_MEDIA_SLOT_IDS)[number];

/**
 * **Τι είσοδο δέχεται η θέση** — δεδομένα, όχι διαδρομή: το πού γράφεται το αποφασίζει ο καταναλωτής (ιδιώτης σήμερα,
 * γραφείο στη Φ6), ώστε ο καταχωρητής να μη γνωρίζει κανέναν χώρο.
 */
export type ListingMediaSlotInput =
  | { readonly kind: 'photo' }
  | { readonly kind: 'drawing'; readonly drawing: ListingDrawingKind }
  | { readonly kind: 'terrain-survey' }
  | { readonly kind: 'spatial-tour' };

/** Η κατάσταση μιας θέσης, όπως τη βλέπει ο αγοραστής. */
export type ListingMediaSlotStatus =
  | { readonly kind: 'loading' }
  /** Καμία δημοσιευμένη αγγελία να ρωτηθεί (`absent` · `error`) — «δεν ξέρω», **ποτέ** «λείπει». */
  | { readonly kind: 'unpublished' }
  | { readonly kind: 'empty' }
  | { readonly kind: 'published'; readonly count: number };

interface ListingMediaSlotDefinition {
  /** Έχει νόημα η θέση γι' αυτό το είδος ακινήτου; */
  readonly appliesTo: (type: unknown) => boolean;
  readonly input: ListingMediaSlotInput;
  /** Πόσα στοιχεία της θέσης φτάνουν στον αγοραστή (κριτής Α7 μέσα στους επιλογείς). */
  readonly presentedCount: (listing: PublicListing) => number;
}

const always = (): boolean => true;

/**
 * 🔴 **Ολικό `Record`**: νέα θέση στη λίστα χωρίς απάντηση εδώ **δεν μεταγλωττίζεται** (ίδιο δόγμα με `IMPROVE_SECTIONS`
 * και `OWNER_ENTRY_FOR`).
 */
export const LISTING_MEDIA_SLOTS: Readonly<Record<ListingMediaSlotId, ListingMediaSlotDefinition>> = {
  photos: {
    appliesTo: always,
    input: { kind: 'photo' },
    // Ίδιο μέτρο με την πληρότητα (`completionMediaCounts`): ο γραφέας βάζει στη συλλογή μόνο ό,τι δείχνεται.
    presentedCount: (listing) => listing.gallery.length,
  },
  floorPlan: {
    appliesTo: (type) => uploadableDrawingsOf(type).includes('floor-plan'),
    input: { kind: 'drawing', drawing: 'floor-plan' },
    presentedCount: (listing) => presentedDrawingsOf(listing, 'floor-plan').length,
  },
  plotPlan: {
    appliesTo: (type) => uploadableDrawingsOf(type).includes('plot-plan'),
    input: { kind: 'drawing', drawing: 'plot-plan' },
    presentedCount: (listing) => presentedDrawingsOf(listing, 'plot-plan').length,
  },
  terrain: {
    // ADR-920 §14.13 Φ1 — «του ανήκει το οικόπεδο» (γη · μονοκατοικία · βίλα), πάνω στην κανονικοποίηση του είδους.
    appliesTo: ownsItsGround,
    input: { kind: 'terrain-survey' },
    presentedCount: (listing) => (presentableTerrain(listing) === null ? 0 : 1),
  },
  tour360: {
    // Κανένας περιορισμός είδους: ποιος διαχειρίζεται την περιήγηση το κρίνει ο διακομιστής (`mayManageTour`).
    appliesTo: always,
    input: { kind: 'spatial-tour' },
    presentedCount: (listing) => (hasListedTour(listing) ? 1 : 0),
  },
};

/** Ισχύει αυτή η θέση γι' αυτό το είδος ακινήτου; */
export function mediaSlotApplies(id: ListingMediaSlotId, type: unknown): boolean {
  return LISTING_MEDIA_SLOTS[id].appliesTo(type);
}

/** Οι θέσεις που ισχύουν για ένα είδος ακινήτου, με τη σειρά της οθόνης. */
export function applicableMediaSlots(type: unknown): readonly ListingMediaSlotId[] {
  return LISTING_MEDIA_SLOT_IDS.filter((id) => mediaSlotApplies(id, type));
}

/** **Τι βλέπει ήδη ο αγοραστής σε αυτή τη θέση** — από τη ζωντανή ανάγνωση της δημόσιας αγγελίας. */
export function mediaSlotStatus(id: ListingMediaSlotId, lookup: PublicListingLookup): ListingMediaSlotStatus {
  switch (lookup.state) {
    case 'loading':
      return { kind: 'loading' };
    case 'absent':
    case 'error':
      return { kind: 'unpublished' };
    case 'found': {
      const count = LISTING_MEDIA_SLOTS[id].presentedCount(lookup.listing);
      return count === 0 ? { kind: 'empty' } : { kind: 'published', count };
    }
  }
}
