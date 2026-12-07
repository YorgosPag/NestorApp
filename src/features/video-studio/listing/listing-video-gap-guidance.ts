/**
 * @fileoverview **«Τι λείπει — ποιος το διορθώνει, και ΠΟΥ»** για το Reel αγγελίας (ADR-956 Δ61).
 * @module features/video-studio/listing/listing-video-gap-guidance
 * @related features/video-studio/listing/listing-video-readiness (ο κριτής — ΠΟΙΑ κενά) ·
 *          lib/owner-property/owner-property-routes (οι πόρτες — `offerEditHref` · `offerSectionHref`) ·
 *          components/video-studio/listing/ListingReelGaps (η οθόνη)
 *
 * 🔑 **Δύο ιδιοκτήτες κενού, ποτέ ανακατεμένοι** (μοτίβο λίστας ρύθμισης Stripe/Shopify): ό,τι διορθώνει ο ίδιος ο
 *    άνθρωπος **στην αγγελία** (`listing`) και ό,τι **δεν** εξαρτάται από αυτόν (`platform` — η δημόσια διεύθυνση της
 *    εγκατάστασης). Το δεύτερο κάτω από «συμπληρώστε στην αγγελία» θα του ζητούσε κάτι που δεν μπορεί να κάνει.
 * 🔑 **Σύνδεσμος μόνο προς οθόνη που ΥΠΑΡΧΕΙ**: προσωπική αγγελία ⇒ βαθύς σύνδεσμος στο πεδίο της φόρμας
 *    (`?edit=media` · `?edit=offers`) ή στην ενότητα «Επισκόπηση» (κατάσταση + διάθεση). Αγγελία γραφείου ⇒ `null`
 *    δηλωμένα: η σελίδα της εντολής δεν έχει επεξεργασία φωτογραφιών/τιμής — μαντεμένη πόρτα θα έστελνε σε λάθος οθόνη.
 * ⚠️ Καθαρό — καμία ανάγνωση, κανένα React.
 */

import type { ListingCustody } from '@/lib/owner-property/listing-custody';
import { offerEditHref, offerSectionHref } from '@/lib/owner-property/owner-property-routes';

import type { ListingVideoGap } from './listing-video-readiness';

/** Ποιος κλείνει το κενό: ο άνθρωπος στην αγγελία, ή η εγκατάσταση (διαχειριστής). */
export type ListingVideoGapOwner = 'listing' | 'platform';

/** Η ΜΙΑ δήλωση ιδιοκτήτη ανά κενό — δεμένη στη ρίζα (`Record`): νέο κενό δεν μεταγλωττίζεται χωρίς απόφαση. */
const GAP_OWNER: Readonly<Record<ListingVideoGap, ListingVideoGapOwner>> = {
  'not-published': 'listing',
  photos: 'listing',
  price: 'listing',
  'no-public-origin': 'platform',
};

export function listingVideoGapOwner(gap: ListingVideoGap): ListingVideoGapOwner {
  return GAP_OWNER[gap];
}

/** Τα κενά χωρισμένα ανά ιδιοκτήτη — με τη σειρά του κριτή μέσα σε κάθε ομάδα. */
export function partitionListingVideoGaps(gaps: readonly ListingVideoGap[]): {
  readonly listing: readonly ListingVideoGap[];
  readonly platform: readonly ListingVideoGap[];
} {
  return {
    listing: gaps.filter((gap) => GAP_OWNER[gap] === 'listing'),
    platform: gaps.filter((gap) => GAP_OWNER[gap] === 'platform'),
  };
}

/**
 * **Πού διορθώνεται αυτό το κενό** — η σελίδα της αγγελίας ανοιχτή στο σωστό σημείο, ή `null` όταν δεν υπάρχει οθόνη
 * (αγγελία γραφείου · κενό της εγκατάστασης).
 */
export function listingVideoGapHref(gap: ListingVideoGap, listingId: string, custody: ListingCustody['kind']) {
  if (custody !== 'personal') return null;
  switch (gap) {
    case 'photos':
      return offerEditHref(listingId, 'media');
    case 'price':
      return offerEditHref(listingId, 'offers');
    case 'not-published':
      return offerSectionHref(listingId, 'overview');
    case 'no-public-origin':
      return null;
  }
}
