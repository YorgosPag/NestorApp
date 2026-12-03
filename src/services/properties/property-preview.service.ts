/**
 * @fileoverview **Η ΠΡΟΕΠΙΣΚΟΠΗΣΗ ΕΝΟΣ ΑΚΙΝΗΤΟΥ** — ό,τι χρειάζεται η κάρτα του hover, για ακίνητο **γραφείου** (`prop_*`)
 *   **και** ιδιώτη υπό θεματοφυλακή (`ownp_*`), από μία πόρτα.
 * @related `lib/properties/property-preview-request.ts` (συμβόλαιο) · `app/api/property-preview/route.ts` ·
 *   `services/listings/owned-listing-projection.ts` (κηδεμονία + προβολή)
 * @module services/properties/property-preview.service
 *
 * 🔑 **ΚΑΝΕΝΑΣ νέος κριτής, ΚΑΜΙΑ νέα ανάγνωση εγγράφου**:
 *  - «ποιος δικαιούται;» = `lookupOwnedProjection` — ο ίδιος κριτής κηδεμονίας (`mayAdminister`, CHECK 3.56) με το
 *    μητρώο λήξεων και την προεπισκόπηση αγγελίας. Απούσα και ξένη ⇒ **ίδια** απάντηση (`null`).
 *  - τα στοιχεία = `ownedListingShape` (η ΙΔΙΑ προβολή με την κάρτα αγγελίας)·
 *  - το εξώφυλλο γραφείου = `listPropertyMedia` → `propertyPhotosOf` (η δηλωμένη σειρά: πρώτη ό,τι βλέπει ο κόσμος
 *    πρώτο) → **παράγωγο** ADR-899· το εξώφυλλο ιδιώτη = `publicationThumbnailOf` (το αποτύπωμα της δημοσίευσης).
 * ⛔ **Δεν καλείται** το `resolvePublicationFacts`: η κάρτα δεν δείχνει έτος κατασκευής ή διοικητική περιοχή — θα
 *   ήταν αναγνώσεις που πληρώνει κάθε hover χωρίς να φανούν ποτέ.
 * ⛔ **Τίποτα δεν γράφεται.**
 */

import 'server-only';

import type { Firestore as AdminFirestore } from 'firebase-admin/firestore';

import { FILE_CATEGORIES } from '@/config/domain-constants';
import { listingImageSrcSet } from '@/lib/listings/listing-images';
import { publicationThumbnailOf } from '@/lib/owner-property/owner-listing-thumbnail';
import { propertyPhotosOf, type PropertyPhotoDeclarationSource } from '@/lib/properties/property-photos';
import type { PropertyPreview, PropertyPreviewCover, PropertyPreviewFacts } from '@/lib/properties/property-preview-request';
import { lookupOwnedProjection, ownedListingShape } from '@/services/listings/owned-listing-projection';
import { createModuleLogger } from '@/lib/telemetry';
import { listPropertyMedia } from '@/services/property-media/property-media.service';
import type { OwnerProperty } from '@/types/owner-property';
import type { PublicListing } from '@/types/public-listing';

/**
 * Πόσες εγγραφές φωτογραφιών διαβάζονται για να βρεθεί το εξώφυλλο. Η δηλωμένη σειρά (`publishedMediaOrder`) μπορεί
 * να βάλει πρώτη οποιαδήποτε — άρα χρειάζεται το σύνολο, όχι η πρώτη· το ίδιο όριο με την καρτέλα «Φωτογραφίες».
 */
const COVER_CANDIDATES_LIMIT = 30;

const NO_COVER: PropertyPreviewCover = { kind: 'none' };

const logger = createModuleLogger('property-preview.service');

/** Μόνο τα πεδία της κάρτας — το υπόλοιπο σχήμα δεν φεύγει από τον διακομιστή. */
function factsOf(listing: PublicListing): PropertyPreviewFacts {
  return {
    title: listing.title,
    type: listing.type,
    areaSqm: listing.areaSqm,
    areaKind: listing.areaKind,
    netAreaSqm: listing.netAreaSqm,
    floor: listing.floor,
    floorKind: listing.floorKind,
    position: listing.position,
  };
}

/** Ακίνητο ιδιώτη ⇒ η μικρογραφία της δημοσιευμένης αγγελίας (ό,τι βλέπει ο κόσμος), αλλιώς δηλωμένη απουσία. */
function ownerCoverOf(property: OwnerProperty): PropertyPreviewCover {
  const thumbnail = publicationThumbnailOf(property);
  if (thumbnail === null) return NO_COVER;
  return {
    kind: 'photo',
    src: thumbnail.url,
    srcSet: listingImageSrcSet(thumbnail) ?? null,
    width: thumbnail.width,
    height: thumbnail.height,
    focalPoint: thumbnail.focalPoint ?? null,
  };
}

/**
 * Τα πεδία δήλωσης φωτογραφιών από το έγγραφο του ακινήτου. Η προβολή (`ProjectableProperty`) δεν τα τυποποιεί,
 * αλλά το έγγραφο απλώνεται αυτούσιο στο `readCompanyProjection` — η ανάγνωση με `in` τα παίρνει **τυπωμένα ως
 * `unknown`**, και το `agencyMediaDeclaration` (μέσα στο `propertyPhotosOf`) τα επικυρώνει.
 */
function photoDeclarationOf(property: object): PropertyPhotoDeclarationSource {
  return {
    publishedMediaOrder: 'publishedMediaOrder' in property ? property.publishedMediaOrder : undefined,
    publishedPhotoCaptureSpots: 'publishedPhotoCaptureSpots' in property ? property.publishedPhotoCaptureSpots : undefined,
  };
}

/** Ακίνητο γραφείου ⇒ η πρώτη φωτογραφία κατά τη δηλωμένη σειρά, ως παράγωγο (ADR-899) — ποτέ το πρωτότυπο. */
async function companyCoverOf(
  companyId: string,
  propertyId: string,
  declaration: PropertyPhotoDeclarationSource,
): Promise<PropertyPreviewCover> {
  const files = await listPropertyMedia({
    companyId,
    propertyId,
    category: FILE_CATEGORIES.PHOTOS,
    limit: COVER_CANDIDATES_LIMIT,
  });
  const cover = propertyPhotosOf(files, declaration).photos[0];
  if (cover === undefined) return NO_COVER;
  return {
    kind: 'photo',
    src: cover.preview?.src ?? cover.url,
    srcSet: cover.preview?.srcSet ?? null,
    width: cover.dimensions?.width ?? null,
    height: cover.dimensions?.height ?? null,
    focalPoint: null,
  };
}

/**
 * **Η προεπισκόπηση του ακινήτου που ο αιτών δικαιούται** — `null` = απούσα ή ξένη (ίδια απάντηση, επίτηδες).
 *
 * @param companyId ο μισθωτής του αιτούντος, από το `ctx` του `withAuth` — ποτέ από το αίτημα.
 */
export async function readPropertyPreview(
  db: AdminFirestore,
  propertyId: string,
  uid: string,
  companyId: string,
): Promise<PropertyPreview | null> {
  const owned = await lookupOwnedProjection(db, propertyId, uid, companyId);
  if (owned.kind === 'absent') return null;
  const facts = factsOf(ownedListingShape(owned));
  const cover =
    owned.ownerProperty !== null
      ? ownerCoverOf(owned.ownerProperty)
      : await companyCoverOf(companyId, propertyId, photoDeclarationOf(owned.property));
  return { facts, cover };
}

/**
 * **Μαζική ανάγνωση** (ADR-958 §3.4) — κάθε ταυτότητα από τον ΙΔΙΟ δρόμο ({@link readPropertyPreview}: ίδιος κριτής
 * κηδεμονίας, καμία νέα ανάγνωση). Απούσες/ξένες **λείπουν** από το αποτέλεσμα. Το πλήθος το φράζει το συμβόλαιο
 * (`PROPERTY_PREVIEW_MAX_IDS`), όχι αυτή η συνάρτηση.
 * 🔑 **Απομόνωση αποτυχίας** (`allSettled`): ένα ακίνητο που δεν συντίθεται **δεν** ρίχνει τα υπόλοιπα 23· γράφεται στο
 *   log και λείπει — ο browser το δείχνει «δεν φορτώθηκε», όπως πριν.
 */
export async function readPropertyPreviews(
  db: AdminFirestore,
  propertyIds: readonly string[],
  uid: string,
  companyId: string,
): Promise<Record<string, PropertyPreview>> {
  const settled = await Promise.allSettled(propertyIds.map((id) => readPropertyPreview(db, id, uid, companyId)));
  const found: Record<string, PropertyPreview> = {};
  settled.forEach((outcome, index) => {
    const propertyId = propertyIds[index];
    if (outcome.status === 'fulfilled') {
      if (outcome.value !== null) found[propertyId] = outcome.value;
      return;
    }
    logger.error('Η προεπισκόπηση του ακινήτου δεν συντέθηκε', {
      data: { propertyId },
      error: outcome.reason instanceof Error ? outcome.reason.message : String(outcome.reason),
    });
  });
  return found;
}
