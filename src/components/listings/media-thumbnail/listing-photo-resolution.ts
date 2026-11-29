/**
 * @fileoverview **ΦΤΑΝΕΙ Η ΑΝΑΛΥΣΗ ΑΥΤΗΣ ΤΗΣ ΦΩΤΟΓΡΑΦΙΑΣ ΓΙΑ ΑΓΓΕΛΙΑ;** — ο ΕΝΑΣ κριτής.
 * @related ADR-866 §2.12 · ADR-899 §3.7 (μετρημένες διαστάσεις) · components/search-results/listing-card-frame
 * @module components/listings/media-thumbnail/listing-photo-resolution
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🏆 ΤΟ ΚΑΤΩΦΛΙ ΕΙΝΑΙ ΤΟΥ ΚΛΑΔΟΥ, ΟΧΙ ΔΙΚΟ ΜΑΣ (έρευνα 2026-11-29)
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Airbnb (help 3024: «at least 1024px × 683px»), Vrbo και Google Hotel listings συμφωνούν στο **ίδιο** ελάχιστο:
 * **1024 × 683**. Είναι **3:2** — ακριβώς ο λόγος της κάρτας μας ({@link LISTING_CARD_ASPECT}). Άρα το μικρό όριο
 * **παράγεται** από το μεγάλο και τον λόγο της κάρτας· κανένας δεύτερος χειρόγραφος αριθμός.
 * (Zillow: ελάχιστο 330×220, **προτείνει** 1536×1152 — πρόταση, όχι όριο.)
 *
 * ⚠️ **Κάθε προσανατολισμός**: η κρίση γίνεται σε **μακριά / κοντή** πλευρά — μια κάθετη 683×1024 είναι εξίσου καλή.
 * ⚠️ **Χωρίς μέτρηση ⇒ `unknown`, ποτέ «χαμηλή»**: οι διαστάσεις τις γράφει μόνο ο διακομιστής (finalize trigger).
 *    Μια φωτογραφία που μόλις ανέβηκε δεν έχει μετρηθεί ακόμη· να την λέγαμε «χαμηλής ανάλυσης» θα ήταν μαντεψιά.
 * ⚠️ **Πληροφορία, ΟΧΙ φραγμός**: η δημοσίευση μένει απόφαση του ανθρώπου (καμία πλατφόρμα δεν μπλοκάρει πάνω από
 *    το τεχνικό ελάχιστο· μόνο ενημερώνει).
 *
 * ⚠️ **Καθαρό module** — κανένα React, κανένα I/O.
 */

import type { ImageDimensions } from '@/lib/images/image-dimensions';
import { LISTING_CARD_ASPECT } from '@/components/search-results/listing-card-frame';

/** Το ελάχιστο της **μακριάς** πλευράς (px) — κοινό ελάχιστο Airbnb / Vrbo / Google Hotel. */
export const LISTING_PHOTO_MIN_LONG_EDGE_PX = 1024;

/** Το ελάχιστο της **κοντής** πλευράς — παράγεται από τον λόγο της κάρτας (3:2 ⇒ 683). */
export const LISTING_PHOTO_MIN_SHORT_EDGE_PX = Math.round(
  (LISTING_PHOTO_MIN_LONG_EDGE_PX * LISTING_CARD_ASPECT.h) / LISTING_CARD_ASPECT.w,
);

/** Η ετυμηγορία — **κλειστό σύνολο**, με τις διαστάσεις όπου χρειάζεται να ειπωθούν. */
export type ListingPhotoResolution =
  | { readonly kind: 'ok' }
  | { readonly kind: 'low'; readonly width: number; readonly height: number }
  | { readonly kind: 'unknown' };

/** **Φτάνει η ανάλυση;** — `unknown` όταν δεν μετρήθηκε (ποτέ μαντεψιά). */
export function listingPhotoResolutionOf(dimensions: ImageDimensions | null): ListingPhotoResolution {
  if (dimensions === null) return { kind: 'unknown' };
  const { width, height } = dimensions;
  const long = Math.max(width, height);
  const short = Math.min(width, height);
  return long < LISTING_PHOTO_MIN_LONG_EDGE_PX || short < LISTING_PHOTO_MIN_SHORT_EDGE_PX
    ? { kind: 'low', width, height }
    : { kind: 'ok' };
}
