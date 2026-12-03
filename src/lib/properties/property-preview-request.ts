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

/**
 * **Η απάντηση της ΜΑΖΙΚΗΣ ανάγνωσης** (ADR-958 §3.4): ό,τι ο αιτών δικαιούται, ανά ταυτότητα. Απούσα ή ξένη ταυτότητα
 * **λείπει** από το αντικείμενο — ίδια απάντηση για τα δύο (καμία απογραφή ξένου χαρτοφυλακίου), όπως το παλιό 404.
 */
export interface PropertyPreviewsResponse {
  readonly previews: Readonly<Record<string, PropertyPreview>>;
}

/**
 * Το πολύ τόσες ταυτότητες ανά αίτημα. Ο batcher του browser (`usePropertyPreview`) **δεν** το ξεπερνά ποτέ· ο διακομιστής
 * το επιβάλλει (400) ώστε ένα αίτημα να μη γίνει ποτέ ανεξέλεγκτος αριθμός αναγνώσεων.
 */
export const PROPERTY_PREVIEW_MAX_IDS = 24;

/** Η διαδρομή για μία ή περισσότερες ταυτότητες — επαναλαμβανόμενη παράμετρος, κωδικοποιημένη. */
export function propertyPreviewsPath(propertyIds: readonly string[]): string {
  const params = new URLSearchParams();
  for (const propertyId of propertyIds) params.append(PROPERTY_ID, propertyId);
  return `${ROUTE}?${params.toString()}`;
}

function isValidPropertyId(raw: string): boolean {
  return raw.length > 0 && raw.length <= MAX_PROPERTY_ID_LENGTH && raw.trim() === raw;
}

/**
 * Αυστηρή: **όλες** οι τιμές έγκυρες (κενή, με κενά γύρω ή υπερβολικά μακριά ⇒ `null` για όλο το αίτημα), διπλότυπα
 * αφαιρούνται, και μετά την αφαίρεση το πολύ {@link PROPERTY_PREVIEW_MAX_IDS}. Καμία ταυτότητα ⇒ `null`.
 */
export function readPropertyPreviewPropertyIds(params: URLSearchParams): readonly string[] | null {
  const raw = params.getAll(PROPERTY_ID);
  if (raw.length === 0 || !raw.every(isValidPropertyId)) return null;
  const unique = [...new Set(raw)];
  return unique.length > PROPERTY_PREVIEW_MAX_IDS ? null : unique;
}
