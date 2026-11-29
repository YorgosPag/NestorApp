import 'server-only';

/**
 * @fileoverview **Μια έκδοση λογοτύπου για ανώνυμο αναγνώστη** — εύρεση + bytes (ADR-951 §4.11).
 * @module server/company/brand-logo-public-read.server
 * @related lib/company/brand-logo-public-url (η διεύθυνση) · server/company/brand-logo-image.server (ο ΕΝΑΣ αναγνώστης bytes)
 *
 * 🔑 **Μόνο καταγεγραμμένες εκδόσεις**: το `fileId` λύνεται **μόνο** μέσα από το `brand_logo_versions` — ποτέ ως
 *    διαδρομή Storage. Ό,τι δεν είναι έκδοση λογοτύπου χώρου δεν υπάρχει για αυτή την πόρτα.
 * 🔑 **Ακριβώς ένα** έγγραφο, με id = `fileId`, κάτω από `companies/{X}`. Δύο ή κανένα ⇒ `null`, ποτέ «το πρώτο».
 *    Η αναφορά πρέπει να ζει στον ΙΔΙΟ χώρο `X` — τον έλεγχο κατόχου τον κάνει ο `readPdfBrandImage`.
 * 🔑 Δύο βήματα, επίτηδες: η **εύρεση** δίνει το sha256 (το ETag) ⇒ ένα `If-None-Match` απαντιέται χωρίς ανάγνωση
 *    Storage· τα **bytes** διαβάζονται καρφωμένα στη γενιά GCS και ελέγχονται με το sha256 **πριν** φύγουν.
 * 🔑 Κάθε αποτυχία ⇒ `null` — ο ανώνυμος δεν μαθαίνει ποτέ **γιατί**. Ποτέ δεν πετά.
 * ℹ️ Οι εκδόσεις δεν σβήνονται ποτέ ⇒ ένα URL σε email που στάλθηκε πριν χρόνια δουλεύει ακόμη.
 */

import type { DocumentReference } from 'firebase-admin/firestore';

import { COLLECTIONS, SUBCOLLECTIONS } from '@/config/firestore-collections';
import { getAdminFirestore } from '@/lib/firebaseAdmin';
import type { PdfBrandImage } from '@/lib/company/brand-logo-image';
import { brandLogoVersionOf } from '@/lib/company/brand-logo-ref';
import { createModuleLogger } from '@/lib/telemetry';
import type { CompanyBrandLogo } from '@/types/company-brand';
import { readPdfBrandImage } from './brand-logo-image.server';

const logger = createModuleLogger('BrandLogoPublicRead');

/** Το πεδίο της έκδοσης με το οποίο τη βρίσκει η δημόσια πόρτα — δείκτης `COLLECTION_GROUP` στο `firestore.indexes.json`. */
export const BRAND_LOGO_VERSION_FILE_ID_FIELD = 'brandLogo.fileId';

/** Μια έκδοση που βρέθηκε, με τον χώρο που την κατέχει. */
export interface PublicBrandLogoVersion {
  readonly companyId: string;
  readonly brandLogo: CompanyBrandLogo;
}

/** Ο χώρος-γονέας της έκδοσης — μόνο αν η έκδοση ζει ακριβώς στο `companies/{X}/brand_logo_versions`. */
function ownerCompanyIdOf(ref: DocumentReference): string | null {
  const company = ref.parent.parent;
  return company !== null && company.parent.id === COLLECTIONS.COMPANIES ? company.id : null;
}

/** Η έκδοση `fileId` και ο κάτοχός της — ή `null`. */
export async function findPublicBrandLogoVersion(fileId: string): Promise<PublicBrandLogoVersion | null> {
  try {
    const snapshot = await getAdminFirestore()
      .collectionGroup(SUBCOLLECTIONS.COMPANY_BRAND_LOGO_VERSIONS)
      .where(BRAND_LOGO_VERSION_FILE_ID_FIELD, '==', fileId)
      .limit(2)
      .get();
    if (snapshot.size !== 1) {
      if (snapshot.size > 1) logger.warn('Brand logo fileId ambiguous', { fileId, matches: snapshot.size });
      return null;
    }
    const doc = snapshot.docs[0];
    const companyId = ownerCompanyIdOf(doc.ref);
    const version = brandLogoVersionOf(doc.data());
    if (doc.id !== fileId || companyId === null || version === null || version.brandLogo.fileId !== fileId) {
      logger.warn('Brand logo version rejected', { fileId, hasOwner: companyId !== null, validShape: version !== null });
      return null;
    }
    return { companyId, brandLogo: version.brandLogo };
  } catch (error) {
    logger.warn('Public brand logo lookup failed', { fileId, error: error instanceof Error ? error.message : String(error) });
    return null;
  }
}

/** Τα bytes της έκδοσης, αποδεδειγμένα (γενιά + sha256 + κάτοχος) — ή `null`. */
export function readPublicBrandLogoImage(version: PublicBrandLogoVersion): Promise<PdfBrandImage | null> {
  return readPdfBrandImage(version.brandLogo, version.companyId);
}
