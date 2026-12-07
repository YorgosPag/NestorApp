/**
 * @fileoverview **Ο κριτής του Reel αγγελίας** — «τι λείπει;» πριν από οποιοδήποτε χρονολόγιο (ADR-956 Δ17 · Δ54 · Δ55 ·
 *   ADR-961 Φ2).
 * @module features/video-studio/listing/listing-video-readiness
 *
 * 🔑 **ΜΙΑ πηγή περιεχομένου: η `PublicListing`** (μέσω του συνόρου ανάγνωσης, CHECK 3.74). Υπάρχει μόνο όταν η αγγελία
 *    είναι δημοσιευμένη ⇒ `null` = κενό `not-published` **και για γραφείο και για ιδιώτη**: χωρίς αυτήν δεν υπάρχει
 *    δημοσιεύσιμο υλικό, και τα ιδιωτικά μέσα του κατόχου (opt-in δημοσίευσης) δεν μπαίνουν ποτέ σε βίντεο.
 * 🔑 **Ιδιώτης ⇒ το QR είναι το ΜΟΝΟ κανάλι** (Δ55): χωρίς δημόσια, προσβάσιμη διεύθυνση (`publicUrl` +
 *    `isPubliclyReachableHttps`, το κριτήριο του τυπωμένου QR, ADR-923 §5.13 Σ7) ⇒ κενό `no-public-origin`. Ένα βίντεο
 *    κυκλοφορεί για πάντα· QR προς localhost είναι νεκρό. Γραφείο ⇒ καμία εξάρτηση από origin (κάρτα με τηλέφωνο).
 * 🔑 Η κάτοψη και η βόλτα στο 3D είναι **συμβουλή**, ποτέ φράχτης.
 * 🔑 **Επιλογή + σειρά φωτογραφιών του Reel (ADR-956 Δ59)**: ΟΨΗ πάνω στις ήδη δημόσιες φωτογραφίες, ποτέ δεύτερος γραφέας
 *    της σειράς της αγγελίας (`publishedMediaOrder`, ADR-841 Α14.7). Ταυτότητα = `ListingImage.url` (η βάση των edits,
 *    `recipe-basis`). Εφαρμόζεται ΠΡΙΝ από το ελάχιστο, ώστε ο κριτής να κρίνει ό,τι θα δει ο θεατής.
 * ⚠️ Καθαρό — καμία ανάγνωση, κανένα React.
 */

import { isPubliclyReachableHttps, publicUrl } from '@/lib/http/public-origin';
import { listingDetailHref } from '@/lib/listings/listing-routes';
import { orderByDeclaration } from '@/lib/ordering/declared-order';
import type { ListingCustody } from '@/lib/owner-property/listing-custody';
import { resolveDisplayPrice } from '@/lib/properties/price-resolver';
import type { ListingImage, PublicListing } from '@/types/public-listing';

/** Ελάχιστες φωτογραφίες (εξώφυλλο + συλλογή) — ίδιο κατώφλι με το Reel εταιρείας. */
export const LISTING_VIDEO_MIN_PHOTOS = 3;

export type ListingVideoGap = 'not-published' | 'photos' | 'price' | 'no-public-origin';

/** Συμβουλή, όχι φράχτης: λείπει κάτοψη · υπάρχει 3D που δεν μπαίνει ακόμη (⏳, καμία πηγή καρέ). */
export type ListingVideoAdvice = 'floorplan' | 'tour3d';

export type ListingVideoReadiness =
  | {
      readonly kind: 'incomplete';
      readonly gaps: readonly ListingVideoGap[];
      /** Οι **διαφορετικές** φωτογραφίες που θα έμπαιναν στο βίντεο (μετά την επιλογή του Reel). */
      readonly photoCount: number;
      /** Πόσες φωτογραφίες της αγγελίας είναι **ίδιες** με άλλη και μετρούν μία φορά — η εξήγηση του «3 δημοσιευμένα / 2». */
      readonly duplicateCount: number;
    }
  | {
      readonly kind: 'ready';
      readonly listing: PublicListing;
      /** Εξώφυλλο πρώτο, μετά η συλλογή με τη σειρά της αγγελίας, χωρίς διπλότυπα. */
      readonly photos: readonly ListingImage[];
      readonly floorplan: ListingImage | null;
      /** Ιδιώτης: η δημόσια σελίδα για το QR. Γραφείο: `null` (δεν χρειάζεται). */
      readonly qrUrl: string | null;
      readonly advice: readonly ListingVideoAdvice[];
    };

/**
 * Η επιλογή του ανθρώπου για το Reel: **αραιή** δήλωση πάνω στα url της αγγελίας (`orderByDeclaration`). Φωτογραφία που
 * μπήκε αργότερα στην αγγελία πάει στην ουρά με τη σειρά της αγγελίας· όποια έφυγε απλώς δεν εμφανίζεται.
 */
export interface ListingReelPhotoSelection {
  /** Η σειρά που είπε ο άνθρωπος (url)· ό,τι λείπει ακολουθεί με τη σειρά της αγγελίας. */
  readonly order: readonly string[];
  /** Τα url που ΔΕΝ μπαίνουν στο βίντεο (μένουν στην αγγελία). */
  readonly excluded: readonly string[];
}

export const EMPTY_LISTING_REEL_PHOTO_SELECTION: ListingReelPhotoSelection = { order: [], excluded: [] };

export interface ListingVideoReadinessInput {
  readonly listing: PublicListing | null;
  /** Η επιλογή του Reel· απούσα ⇒ όλες, με τη σειρά της αγγελίας (bit-ίδιο με πριν). */
  readonly photoSelection?: ListingReelPhotoSelection;
  readonly custody: ListingCustody['kind'];
  /** Η δημόσια σελίδα της αγγελίας — `null` αν δεν ξέρουμε δημόσια, προσβάσιμη διεύθυνση ({@link listingPublicPageUrl}). */
  readonly publicPageUrl: string | null;
}

/** Η απόλυτη δημόσια σελίδα της αγγελίας, μόνο αν είναι πράγματι προσβάσιμη από έξω — αλλιώς `null`. */
export function listingPublicPageUrl(listingId: string): string | null {
  const url = publicUrl(listingDetailHref(listingId));
  return url !== null && isPubliclyReachableHttps(url) ? url : null;
}

/** Οι φωτογραφίες της αγγελίας χωρίς διπλότυπα, **και** πόσα διπλότυπα αφαιρέθηκαν. */
export interface ListingVideoPhotoSet {
  readonly photos: ListingImage[];
  readonly duplicateCount: number;
}

/**
 * **Το ΕΝΑ dedupe** των φωτογραφιών του βίντεο. Ταυτότητα = `url`· το δημόσιο url είναι **διεύθυνση περιεχομένου**
 * (sha256 των bytes του ραφιού, ADR-841 §7 Α12) ⇒ ίδιο url = ίδια εικόνα. Το πλήθος των διπλότυπων **δεν** πετιέται
 * σιωπηλά: ο άνθρωπος βλέπει «3 δημοσιευμένα» και πρέπει να μάθει γιατί το βίντεο μετρά λιγότερες (ADR-956 Δ17).
 * ⚠️ **Διπλότυπο = ίδια εικόνα ΜΕΣΑ στη συλλογή** (ό,τι δημοσίευσε ο άνθρωπος). Το εξώφυλλο που ξαναεμφανίζεται στη
 *    συλλογή είναι **δομικό**, όχι λάθος του ανθρώπου (`lib/listings/listing-images`: ταυτότητα = url, Φ4) ⇒ δεν μετρά.
 */
export function listingVideoPhotoSet(listing: PublicListing): ListingVideoPhotoSet {
  const all = listing.coverImage !== null ? [listing.coverImage, ...listing.gallery] : [...listing.gallery];
  const seen = new Set<string>();
  const photos = all.filter((image) => (seen.has(image.url) ? false : (seen.add(image.url), true)));
  const distinctInGallery = new Set(listing.gallery.map((image) => image.url)).size;
  return { photos, duplicateCount: listing.gallery.length - distinctInGallery };
}

export function listingVideoPhotos(listing: PublicListing): ListingImage[] {
  return listingVideoPhotoSet(listing).photos;
}

/**
 * **Οι φωτογραφίες του βίντεο**: η δηλωμένη σειρά πρώτα, η ουρά με τη σειρά της αγγελίας, χωρίς τις εξαιρεμένες. Καθαρή·
 * άγνωστο url (φωτογραφία που έφυγε) αγνοείται, ποτέ τρύπα.
 */
export function selectListingVideoPhotos(
  photos: readonly ListingImage[],
  selection: ListingReelPhotoSelection,
): ListingImage[] {
  const excluded = new Set(selection.excluded);
  return orderListingReelPhotos(photos, selection.order).filter((photo) => !excluded.has(photo.url));
}

/** ΟΛΕΣ οι φωτογραφίες στη σειρά του Reel (και οι εξαιρεμένες, για τον επιλογέα): δηλωμένες πρώτα, η ουρά όπως η αγγελία. */
export function orderListingReelPhotos(photos: readonly ListingImage[], order: readonly string[]): ListingImage[] {
  const position = new Map(photos.map((photo, i) => [photo.url, i]));
  const at = (photo: ListingImage) => position.get(photo.url) ?? 0;
  return [...orderByDeclaration(photos, (photo) => photo.url, order, (a, b) => at(a) - at(b))];
}

/** Μέσα/έξω από το βίντεο — ιδεμποτικό· η σειρά δεν αγγίζεται (επαναφορά ⇒ στην ίδια θέση). */
export function withListingReelPhoto(
  selection: ListingReelPhotoSelection,
  url: string,
  included: boolean,
): ListingReelPhotoSelection {
  const rest = selection.excluded.filter((entry) => entry !== url);
  return { order: selection.order, excluded: included ? rest : [...rest, url] };
}

/** Μπορεί να βγει ακόμη μία; Ποτέ κάτω από το ελάχιστο ⇒ ποτέ βίντεο που χάνεται από επιλογή (Δ59, φράχτης). */
export function canExcludeListingReelPhoto(photos: readonly ListingImage[], selection: ListingReelPhotoSelection): boolean {
  return selectListingVideoPhotos(photos, selection).length > LISTING_VIDEO_MIN_PHOTOS;
}

function gapsOf(listing: PublicListing, photoCount: number, custody: ListingCustody['kind'], url: string | null): ListingVideoGap[] {
  const gaps: ListingVideoGap[] = [];
  if (photoCount < LISTING_VIDEO_MIN_PHOTOS) gaps.push('photos');
  if (resolveDisplayPrice(listing).kind !== 'priced') gaps.push('price');
  if (custody === 'personal' && url === null) gaps.push('no-public-origin');
  return gaps;
}

export function listingVideoReadiness({ listing, custody, publicPageUrl, photoSelection }: ListingVideoReadinessInput): ListingVideoReadiness {
  if (listing === null) return { kind: 'incomplete', gaps: ['not-published'], photoCount: 0, duplicateCount: 0 };
  const { photos: all, duplicateCount } = listingVideoPhotoSet(listing);
  const photos = photoSelection ? selectListingVideoPhotos(all, photoSelection) : all;
  const gaps = gapsOf(listing, photos.length, custody, publicPageUrl);
  if (gaps.length > 0) return { kind: 'incomplete', gaps, photoCount: photos.length, duplicateCount };
  const floorplan = listing.floorplans[0]?.value ?? null;
  const advice: ListingVideoAdvice[] = [];
  if (floorplan === null) advice.push('floorplan');
  if (listing.models.length > 0) advice.push('tour3d');
  return { kind: 'ready', listing, photos, floorplan, qrUrl: custody === 'personal' ? publicPageUrl : null, advice };
}
