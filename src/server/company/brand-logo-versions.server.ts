import 'server-only';

/**
 * @fileoverview **Το ιστορικό εκδόσεων του λογοτύπου και η «Επαναφορά»** (ADR-951 §4.4).
 * @module server/company/brand-logo-versions.server
 * @related server/company/brand-logo-store.server (ο ΕΝΑΣ γραφέας) · lib/company/brand-logo-ref (`brandLogoVersionOf`)
 *
 * 🔑 **Μοτίβο ιστορικού εκδόσεων (Figma · Google Docs), πιο αυστηρό**: η επαναφορά **δεν** ανεβάζει τίποτα — ξαναδείχνει
 *    το ΙΔΙΟ αμετάβλητο asset (ίδιο `fileId`, ίδια γενιά, ίδιο sha256). Το Odoo αντικαθιστά επί τόπου και δεν έχει πίσω.
 * 🔑 Πριν την επαναφορά αποδεικνύεται ότι τα bytes **υπάρχουν ακόμη** στην ίδια γενιά και ανήκουν στον χώρο — ποτέ
 *    δείκτης σε κάτι που δεν θα ζωγραφιστεί.
 * 🔑 Η εγγραφή γίνεται από τον ΕΝΑ γραφέα (`applyBrandLogoChange`)· «ήδη τρέχον» κρίνεται **μέσα** στη συναλλαγή.
 * ℹ️ Οι εκδόσεις δεν σβήνονται ποτέ (κανένας γραφέας διαγραφής) ⇒ η ανάγνωση έξω από τη συναλλαγή αρκεί.
 */

import { SUBCOLLECTIONS } from '@/config/firestore-collections';
import type { AuditPerformer } from '@/lib/audit/audit-performer';
import { brandLogoOf, brandLogoVersionOf } from '@/lib/company/brand-logo-ref';
import { nowISO } from '@/lib/date-local';
import { FILE_STORAGE_PLACEMENT_LEGACY } from '@/lib/files/file-storage-placement';
import { statStorageObject } from '@/lib/storage/storage-object-stream';
import { storagePathCustody } from '@/lib/storage/storage-path-custody';
import { createModuleLogger } from '@/lib/telemetry';
import { fileStorageBucket } from '@/server/files/file-record-bucket';
import { resolvePerformer } from '@/server/lib/performer-stamp';
import type { CompanyBrandLogo, CompanyBrandLogoVersion } from '@/types/company-brand';
import { applyBrandLogoChange, brandLogoVersionRef, companyRef, recordBrandLogoChange } from './brand-logo-store.server';

const logger = createModuleLogger('BrandLogoVersions');

/** Πόσες εκδόσεις δείχνει η οθόνη — νεότερες πρώτες. */
export const BRAND_LOGO_VERSIONS_LIMIT = 30;

export type BrandLogoVersionsRead =
  | { readonly kind: 'present'; readonly currentFileId: string | null; readonly versions: readonly CompanyBrandLogoVersion[] }
  | { readonly kind: 'absent' };

export type RestoreBrandLogoOutcome =
  | { readonly kind: 'restored'; readonly brandLogo: CompanyBrandLogo }
  /** Ήδη τρέχον — καμία εγγραφή. */
  | { readonly kind: 'unchanged' }
  /** Καμία τέτοια έκδοση σε αυτόν τον χώρο. */
  | { readonly kind: 'not-found' }
  /** Τα bytes δεν υπάρχουν πια στη γενιά τους, ή δεν είναι του χώρου — δεν επαναφέρεται. */
  | { readonly kind: 'unavailable' }
  | { readonly kind: 'absent' };

/** Οι εκδόσεις του χώρου και ποια είναι τρέχουσα. Έγγραφα χωρίς έγκυρο σχήμα παραλείπονται (με προειδοποίηση). */
export async function listBrandLogoVersions(companyId: string): Promise<BrandLogoVersionsRead> {
  const [company, snapshot] = await Promise.all([
    companyRef(companyId).get(),
    companyRef(companyId).collection(SUBCOLLECTIONS.COMPANY_BRAND_LOGO_VERSIONS)
      .orderBy('createdAt', 'desc').limit(BRAND_LOGO_VERSIONS_LIMIT).get(),
  ]);
  if (!company.exists) return { kind: 'absent' };
  const versions = snapshot.docs.flatMap((doc) => {
    const version = brandLogoVersionOf(doc.data());
    if (version === null) logger.warn('Brand logo version with invalid shape', { companyId, versionId: doc.id });
    return version === null ? [] : [version];
  });
  return { kind: 'present', currentFileId: brandLogoOf(company.data())?.fileId ?? null, versions };
}

/** Τα bytes της έκδοσης υπάρχουν ακόμη, στη γενιά τους, μέσα στον χώρο; */
async function versionBytesPresent(companyId: string, brandLogo: CompanyBrandLogo): Promise<boolean> {
  const custody = storagePathCustody(brandLogo.storagePath);
  if (custody.kind !== 'company' || custody.companyId !== companyId) return false;
  const stat = await statStorageObject(brandLogo.storagePath, { bucket: fileStorageBucket(FILE_STORAGE_PLACEMENT_LEGACY) });
  return stat.kind === 'found' && stat.generation === brandLogo.generation;
}

/** **Επαναφορά** μιας έκδοσης ως τρέχον λογότυπο — το ίδιο asset, νέα ώρα ορισμού, γραμμή Ιστορικού. */
export async function restoreBrandLogoVersion(
  companyId: string, fileId: string, performer: AuditPerformer,
): Promise<RestoreBrandLogoOutcome> {
  const snapshot = await brandLogoVersionRef(companyId, fileId).get();
  const version = snapshot.exists ? brandLogoVersionOf(snapshot.data()) : null;
  if (version === null || version.brandLogo.fileId !== fileId) return { kind: 'not-found' };
  if (!(await versionBytesPresent(companyId, version.brandLogo))) {
    logger.warn('Brand logo version bytes unavailable', { companyId, fileId });
    return { kind: 'unavailable' };
  }
  const actor = await resolvePerformer(performer);
  const brandLogo: CompanyBrandLogo = { ...version.brandLogo, updatedAt: nowISO() };
  const applied = await applyBrandLogoChange(
    companyId, { kind: 'restore', brandLogo }, actor, (previous) => previous?.fileId !== fileId,
  );
  if (applied === null) return { kind: 'absent' };
  if (!applied.written) return { kind: 'unchanged' };
  await recordBrandLogoChange(companyId, applied.previous, brandLogo, actor);
  logger.info('Brand logo restored', { companyId, fileId });
  return { kind: 'restored', brandLogo };
}
