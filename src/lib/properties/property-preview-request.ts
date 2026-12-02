/**
 * @fileoverview **Η ΠΡΟΕΠΙΣΚΟΠΗΣΗ ΕΝΟΣ ΑΚΙΝΗΤΟΥ** — η διαδρομή και το συμβόλαιό της, κοινά σε browser και server.
 *   Ίδιο ιδίωμα με το `lib/listings/listing-preview-request.ts`.
 * @related `app/api/property-preview/route.ts` · `services/properties/property-preview.service.ts` ·
 *   `hooks/properties/usePropertyPreview.ts` · `components/properties/preview/PropertyPreviewCard.tsx`
 * @module lib/properties/property-preview-request
 *
 * 🔑 **Τα στοιχεία είναι στο λεξιλόγιο της κάρτας αγγελίας** (`Pick<PublicListing, …>`): τύπος, εμβαδόν, όροφος, θέση
 *   χάρτη βγαίνουν από την ΙΔΙΑ προβολή (`ownedListingShape`) και αποδίδονται από τις ΙΔΙΕΣ συναρτήσεις με το
 *   `ListingCard` — καμία δεύτερη ερμηνεία του «τι εμβαδόν δείχνω».
 * 🔑 **Μόνο τα πεδία της κάρτας** — όχι ολόκληρο το `PublicListing`: το hover δεν κατεβάζει τιμές, νομιμότητα,
 *   ιστορικό. Μικρή απάντηση = κάρτα που ανοίγει γεμάτη.
 */

import type { PhotoFocalPoint } from '@/lib/listings/photo-focal-point';
import type { PublicListing } from '@/types/public-listing';

const ROUTE = '/api/property-preview';
const PROPERTY_ID = 'propertyId';
/** Ίδιο άνω όριο με τα αναγνωριστικά εγγράφων των διαδρομών ακινήτου (`max(128)`). */
const MAX_PROPERTY_ID_LENGTH = 128;

/** Τα στοιχεία της κάρτας — υποσύνολο της προβολής αγγελίας. `title` = το όνομα του ακινήτου. */
export type PropertyPreviewFacts = Pick<
  PublicListing,
  'title' | 'type' | 'areaSqm' | 'areaKind' | 'netAreaSqm' | 'floor' | 'floorKind' | 'position'
>;

/**
 * **Το εξώφυλλο — ή η ΔΗΛΩΜΕΝΗ απουσία του** (ADR-777 §8.70). Πάντα **παράγωγο** (ADR-899), ποτέ το πρωτότυπο.
 * `width`/`height` = `null` όταν οι διαστάσεις δεν μετρήθηκαν· η κάρτα κρατά ούτως ή άλλως σταθερό πλαίσιο 3:2.
 */
export type PropertyPreviewCover =
  | {
      readonly kind: 'photo';
      readonly src: string;
      readonly srcSet: string | null;
      readonly width: number | null;
      readonly height: number | null;
      readonly focalPoint: PhotoFocalPoint | null;
    }
  | { readonly kind: 'none' };

export interface PropertyPreview {
  readonly facts: PropertyPreviewFacts;
  readonly cover: PropertyPreviewCover;
}

export interface PropertyPreviewResponse {
  readonly preview: PropertyPreview;
}

export function propertyPreviewPath(propertyId: string): string {
  return `${ROUTE}?${new URLSearchParams({ [PROPERTY_ID]: propertyId }).toString()}`;
}

/** Αυστηρή: κενό, με κενά γύρω ή υπερβολικά μακρύ ⇒ `null`. */
export function readPropertyPreviewPropertyId(params: URLSearchParams): string | null {
  const raw = params.get(PROPERTY_ID);
  if (raw === null || raw.length === 0 || raw.length > MAX_PROPERTY_ID_LENGTH || raw.trim() !== raw) return null;
  return raw;
}
