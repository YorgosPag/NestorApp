/**
 * @fileoverview **ΤΟ ΚΟΥΤΙ ΤΗΣ ΜΙΚΡΟΓΡΑΦΙΑΣ ΥΛΙΚΟΥ** — ένας αριθμός, δύο γλώσσες (px για το `sizes`, κλάση για τη διάταξη).
 * @related ADR-866 §2.12 · components/search-results/listing-card-frame
 * @module components/listings/media-thumbnail/listing-media-thumb-box
 *
 * Το ύψος **παράγεται** από τον λόγο της κάρτας (3:2). Η μικρογραφία είναι η κάρτα σε μικρογραφία.
 * ⚠️ Καθαρό module, ώστε η άγκυρα «κλάση = px» να ελέγχεται χωρίς DOM.
 */

import { LISTING_CARD_ASPECT } from '@/components/search-results/listing-card-frame';

const THUMB_WIDTH_PX = 96;

/** Το κουτί σε css px — από αυτό βγαίνει το `sizes` του `<img>`. */
export const LISTING_MEDIA_THUMB_BOX = {
  width: THUMB_WIDTH_PX,
  height: (THUMB_WIDTH_PX * LISTING_CARD_ASPECT.h) / LISTING_CARD_ASPECT.w,
} as const;

/**
 * ⚠️ Στατικό literal: το Tailwind διαβάζει το αρχείο, δεν το εκτελεί. `w-24 h-16` = 96 × 64 (1 μονάδα = 4 px),
 * ακριβώς το {@link LISTING_MEDIA_THUMB_BOX}. Η άγκυρα στο test κρατά τα δύο ίσα.
 */
export const LISTING_MEDIA_THUMB_CLASS = 'w-24 h-16';
