/**
 * @fileoverview Τα props της τεμπέλικης επιφάνειας «Reel αγγελίας» — σε αρχείο **μόνο τύπων**, ώστε οι κεφαλίδες των
 *   αγγελιών να το εισάγουν χωρίς να μπει το στούντιο στο slice τους (ADR-961 Ρ9 · CHECK 3.34).
 * @module components/video-studio/listing/listing-reel-surface-props
 */

import type { ListingCustody } from '@/lib/owner-property/listing-custody';

export interface ListingReelDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** Η ταυτότητα της αγγελίας (= `propertyId` = ταυτότητα της `PublicListing`). */
  readonly listingId: string;
  /** Ποιος κρατά την αγγελία — αποφασίζει κάρτα κλεισίματος γραφείου ή QR ιδιώτη (Δ55). */
  readonly custody: ListingCustody['kind'];
}
