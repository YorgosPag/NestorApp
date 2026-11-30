import 'server-only';

/**
 * @fileoverview **Ο ΕΝΑΣ γραφέας του λογοτύπου εταιρείας** — `companies/{companyId}.brandLogo` και οι εκδόσεις του
 *   `companies/{companyId}/brand_logo_versions/{fileId}` (ADR-ACC-018 §17 · ADR-951 §4.4).
 * @module server/company/brand-logo-store.server
 * @related types/company-brand · server/company/brand-logo-normalize.server · server/company/brand-logo-versions.server
 *
 * **Δύο βήματα, ένας γραφέας** (ADR-951 §4.4):
 * 1. `stageBrandLogo` — κανονικοποίηση (bytes μας, όχι του χρήστη) → ίδιο sha256 με το τρέχον ⇒ `unchanged` → ίδιο
 *    sha256 με **έκδοση του ιστορικού** ⇒ `known` (ADR-951 §4.6: αποθήκευση κατά περιεχόμενο, μοντέλο Git — ίδια bytes =
 *    ίδιο αντικείμενο, ποτέ διπλότυπο) → αλλιώς **νέο** αμετάβλητο αντικείμενο Storage (`uploadPublicFile`: claim πριν
 *    το ανέβασμα). **Κανένας** δείκτης. `brandLogoChangeOf` το μεταφράζει σε αλλαγή (`new` · `restore` · καμία).
 * 2. `prepareBrandLogoSwap` + `writeBrandLogoSwap` — μέσα σε **οποιαδήποτε** συναλλαγή: ο δείκτης, το παράγωγο
 *    `logoURL` και οι εκδόσεις. Έτσι η σύνδεση της επαφής του χώρου γράφει λογότυπο **και** δεσμό σε ΜΙΑ συναλλαγή
 *    (όλα ή τίποτα), χωρίς δεύτερο γραφέα.
 * Τα `setCompanyBrandLogo` / `clearCompanyBrandLogo` / επαναφορά είναι τα δύο βήματα σε δική τους συναλλαγή.
 *
 * ⛔ **ΠΟΤΕ διαγραφή bytes**: το παλιό λογότυπο το δείχνουν παγωμένα στιγμιότυπα εκδομένων παραστατικών
 *    (`InvoiceIssuer.logo`) **και** το ιστορικό εκδόσεων. Η «αφαίρεση» καθαρίζει μόνο τον δείκτη. Ένα staged asset
 *    που δεν έγινε ποτέ τρέχον (η συναλλαγή αρνήθηκε) μένει ακίνδυνο ορφανό — claimed, όπως κάθε ανέβασμα.
 * 🔑 **Αυτοΐαση εκδόσεων**: όποιο λογότυπο αντικαθίσταται χωρίς δική του έκδοση (υπήρχε πριν το ιστορικό) γράφεται ως
 *    `adopted` στην ίδια συναλλαγή — κανένα σενάριο μεταφοράς δεδομένων.
 * 🔑 Το `logoURL` είναι **παράγωγο** για τους αναγνώστες βιτρινών (ADR-312) — δεν το γράφει κανείς άλλος.
 */

import { COLLECTIONS, SUBCOLLECTIONS } from '@/config/firestore-collections';
import { ENTITY_TYPES, FILE_CATEGORIES, FILE_DOMAINS } from '@/config/domain-constants';
import { performerId, type AuditPerformer } from '@/lib/audit/audit-performer';
import { nowISO } from '@/lib/date-local';
import { FieldValue, getAdminFirestore } from '@/lib/firebaseAdmin';
import { FILE_STORAGE_PLACEMENT_LEGACY } from '@/lib/files/file-storage-placement';
import { statStorageObject } from '@/lib/storage/storage-object-stream';
import { isCompanyStorageCustody, storagePathCustody } from '@/lib/storage/storage-path-custody';
import { createModuleLogger } from '@/lib/telemetry';
import type { BrandLogoRefusal } from '@/lib/company/brand-logo-policy';
import { brandLogoOf, brandLogoVersionOf } from '@/lib/company/brand-logo-ref';
import { fileStorageBucket, fileStoragePlacementOfBucket } from '@/server/files/file-record-bucket';
import { auditActorOf, performerStamp, resolvePerformer, type ResolvedPerformer } from '@/server/lib/performer-stamp';
import { generateFileId } from '@/services/enterprise-id.service';
import { EntityAuditService } from '@/services/entity-audit.service';
import { buildProxyUrl, uploadPublicFile } from '@/services/storage-admin/public-upload.service';
import { buildStoragePath } from '@/services/upload/utils/storage-path';
import type { BrandLogoVersionSource, CompanyBrandLogo } from '@/types/company-brand';
import { normalizeBrandLogo, type NormalizedBrandLogo } from './brand-logo-normalize.server';

const logger = createModuleLogger('BrandLogoStore');

/** Τα bytes είναι αμετάβλητα (νέο όνομα σε κάθε ανέβασμα) ⇒ ο browser τα κρατά επ' αόριστον. */
const BRAND_LOGO_CACHE_CONTROL = 'private, max-age=31536000, immutable';

/** Πόσες εκδόσεις με ίδιο sha256 εξετάζονται (διπλότυπα πριν το §4.6 · εκδόσεις χωρίς bytes) — όριο, όχι σάρωση. */
const KNOWN_VERSION_CANDIDATES = 5;

type Tx = FirebaseFirestore.Transaction;

export type StageBrandLogoOutcome =
  /** Νέο αμετάβλητο asset — δεν είναι ακόμη τρέχον. */
  | { readonly kind: 'staged'; readonly brandLogo: CompanyBrandLogo }
  /** Ίδια bytes με το τρέχον — τίποτα να γραφτεί. */
  | { readonly kind: 'unchanged'; readonly brandLogo: CompanyBrandLogo }
  /** Ίδια bytes με έκδοση του ιστορικού, που υπάρχει ακόμη — γίνεται τρέχον το ΙΔΙΟ asset (κανένα ανέβασμα). */
  | { readonly kind: 'known'; readonly brandLogo: CompanyBrandLogo }
  | { readonly kind: 'refused'; readonly refusal: BrandLogoRefusal }
  | { readonly kind: 'absent' };

type SetBrandLogoOutcome =
  | { readonly kind: 'set'; readonly brandLogo: CompanyBrandLogo }
  | { readonly kind: 'refused'; readonly refusal: BrandLogoRefusal }
  | { readonly kind: 'absent' };

type ClearBrandLogoOutcome = { readonly kind: 'cleared' } | { readonly kind: 'absent' };

/**
 * Τι γίνεται τρέχον:
 * - `new`: ένα staged asset — γεννά την έκδοσή του (`source`)·
 * - `restore`: μια υπάρχουσα έκδοση — κανένα νέο asset, καμία νέα έκδοση·
 * - `clear`: κανένα λογότυπο.
 */
export type BrandLogoChange =
  | { readonly kind: 'new'; readonly brandLogo: CompanyBrandLogo; readonly source: Exclude<BrandLogoVersionSource, 'adopted'> }
  | { readonly kind: 'restore'; readonly brandLogo: CompanyBrandLogo }
  | { readonly kind: 'clear' };

/** Ό,τι διάβασε η συναλλαγή για την αλλαγή — οι αναγνώσεις πριν από κάθε εγγραφή (κανόνας του Firestore). */
export interface BrandLogoSwap {
  readonly companyId: string;
  readonly previous: CompanyBrandLogo | null;
  /** Το προηγούμενο λογότυπο δεν έχει έκδοση ⇒ γράφεται ως `adopted`. */
  readonly adoptPrevious: boolean;
}

/** Τα πεδία του εγγράφου του χώρου που γράφει μια αλλαγή — ο καλών τα ενώνει με τα δικά του σε ΕΝΑ `update`. */
export type BrandLogoFields = Readonly<Record<'brandLogo' | 'logoURL', unknown>>;

export function companyRef(companyId: string) {
  return getAdminFirestore().collection(COLLECTIONS.COMPANIES).doc(companyId);
}

export function brandLogoVersionRef(companyId: string, fileId: string) {
  return companyRef(companyId).collection(SUBCOLLECTIONS.COMPANY_BRAND_LOGO_VERSIONS).doc(fileId);
}

/** Ανεβάζει τα κανονικοποιημένα bytes σε **νέο** αντικείμενο και επιστρέφει την πλήρη εγγραφή. */
async function storeNewBrandLogo(companyId: string, logo: NormalizedBrandLogo, createdBy: string): Promise<CompanyBrandLogo> {
  const fileId = generateFileId();
  const { path: storagePath } = buildStoragePath({
    companyId,
    entityType: ENTITY_TYPES.COMPANY,
    entityId: companyId,
    domain: FILE_DOMAINS.ADMIN,
    category: FILE_CATEGORIES.PHOTOS,
    fileId,
    ext: logo.contentType === 'image/png' ? 'png' : 'jpg',
  });
  const uploaded = await uploadPublicFile({
    storagePath,
    buffer: logo.bytes,
    contentType: logo.contentType,
    cacheControl: BRAND_LOGO_CACHE_CONTROL,
    customMetadata: { sha256: logo.sha256 },
    createdBy,
  });
  // Ο κάδος από εκεί όπου έγραψε **πράγματι** το ανέβασμα — ποτέ μαντεψιά (ADR-895 Α10).
  const placement = fileStoragePlacementOfBucket(uploaded.bucket);
  if (placement === null) throw new Error(`brand logo written to a foreign bucket: ${uploaded.bucket}`);
  const stat = await statStorageObject(storagePath, { bucket: fileStorageBucket(placement) });
  if (stat.kind !== 'found') throw new Error('brand logo vanished right after upload');
  return {
    fileId,
    storagePath,
    generation: stat.generation,
    sha256: logo.sha256,
    contentType: logo.contentType,
    width: logo.width,
    height: logo.height,
    sizeBytes: logo.bytes.length,
    updatedAt: nowISO(),
  };
}

/** **Βήμα 1**: bytes ⇒ αμετάβλητο asset, ή `unchanged` αν η όψη-σε-bytes είναι ήδη το τρέχον. Κανένας δείκτης. */
export async function stageBrandLogo(
  companyId: string, input: Buffer, performer: AuditPerformer,
): Promise<StageBrandLogoOutcome> {
  const normalized = await normalizeBrandLogo(input);
  if (normalized.kind === 'refused') return normalized;
  const current = await companyRef(companyId).get();
  if (!current.exists) return { kind: 'absent' };
  const existing = brandLogoOf(current.data());
  if (existing !== null && existing.sha256 === normalized.logo.sha256) return { kind: 'unchanged', brandLogo: existing };
  const known = await findBrandLogoVersionBySha256(companyId, normalized.logo.sha256);
  if (known !== null) return { kind: 'known', brandLogo: { ...known, updatedAt: nowISO() } };
  return { kind: 'staged', brandLogo: await storeNewBrandLogo(companyId, normalized.logo, performerId(performer)) };
}

/** Τα bytes μιας έκδοσης υπάρχουν ακόμη, στη γενιά τους, μέσα στον χώρο; — ποτέ δείκτης σε κάτι που δεν ζωγραφίζεται. */
export async function brandLogoBytesPresent(companyId: string, brandLogo: CompanyBrandLogo): Promise<boolean> {
  const custody = storagePathCustody(brandLogo.storagePath);
  if (!isCompanyStorageCustody(custody, companyId)) return false;
  const stat = await statStorageObject(brandLogo.storagePath, { bucket: fileStorageBucket(FILE_STORAGE_PLACEMENT_LEGACY) });
  return stat.kind === 'found' && stat.generation === brandLogo.generation;
}

/**
 * Η έκδοση του ιστορικού με αυτά τα bytes, αν τα bytes της υπάρχουν ακόμη (ADR-951 §4.6). Οι εκδόσεις δεν σβήνονται
 * ποτέ ⇒ ανάγνωση έξω από τη συναλλαγή. Αποτυχία ερωτήματος ⇒ `null` με προειδοποίηση: το χειρότερο είναι ένα
 * διπλότυπο στο ιστορικό, ποτέ αποτυχημένο ανέβασμα.
 */
async function findBrandLogoVersionBySha256(companyId: string, sha256: string): Promise<CompanyBrandLogo | null> {
  try {
    const snapshot = await companyRef(companyId).collection(SUBCOLLECTIONS.COMPANY_BRAND_LOGO_VERSIONS)
      .where('companyId', '==', companyId).where('brandLogo.sha256', '==', sha256)
      .limit(KNOWN_VERSION_CANDIDATES).get();
    for (const doc of snapshot.docs) {
      const version = brandLogoVersionOf(doc.data());
      if (version === null || version.brandLogo.fileId !== doc.id) continue;
      if (await brandLogoBytesPresent(companyId, version.brandLogo)) return version.brandLogo;
    }
    return null;
  } catch (error) {
    logger.warn('Brand logo version lookup failed', { companyId, error: error instanceof Error ? error.message : String(error) });
    return null;
  }
}

/**
 * Το βήμα 1 ως αλλαγή: νέο asset ⇒ `new` (γεννά έκδοση `source`) · γνωστό από το ιστορικό ⇒ `restore` (καμία νέα
 * έκδοση) · ίδιο με το τρέχον ⇒ `null` (τίποτα). Η ΜΙΑ μετάφραση για ανέβασμα και εικόνα επαφής.
 */
export function brandLogoChangeOf(
  staged: Extract<StageBrandLogoOutcome, { readonly kind: 'staged' | 'known' | 'unchanged' }>,
  source: Exclude<BrandLogoVersionSource, 'adopted'>,
): BrandLogoChange | null {
  if (staged.kind === 'staged') return { kind: 'new', brandLogo: staged.brandLogo, source };
  if (staged.kind === 'known') return { kind: 'restore', brandLogo: staged.brandLogo };
  return null;
}

/** **Βήμα 2α** (αναγνώσεις): το τρέχον λογότυπο του ήδη διαβασμένου χώρου, και αν έχει έκδοση. */
export async function prepareBrandLogoSwap(tx: Tx, companyId: string, companyData: unknown): Promise<BrandLogoSwap> {
  const previous = brandLogoOf(companyData);
  if (previous === null) return { companyId, previous, adoptPrevious: false };
  const version = await tx.get(brandLogoVersionRef(companyId, previous.fileId));
  return { companyId, previous, adoptPrevious: !version.exists };
}

function versionDoc(
  companyId: string, brandLogo: CompanyBrandLogo, source: BrandLogoVersionSource, actor: ResolvedPerformer | null,
) {
  return {
    companyId,
    brandLogo,
    source,
    createdAt: source === 'adopted' ? brandLogo.updatedAt : nowISO(),
    createdBy: actor?.id ?? null,
    createdByName: actor?.name ?? null,
  };
}

/**
 * **Βήμα 2β** (εγγραφές): οι εκδόσεις μέσα στη συναλλαγή, και τα πεδία του χώρου που ο καλών γράφει στο **δικό του**
 * `update` (ένα έγγραφο, μία εγγραφή). `restore` του ήδη τρέχοντος δεν φτάνει εδώ — το κρίνει ο καλών.
 */
export function writeBrandLogoSwap(tx: Tx, swap: BrandLogoSwap, change: BrandLogoChange, actor: ResolvedPerformer): BrandLogoFields {
  const { companyId, previous } = swap;
  if (previous !== null && swap.adoptPrevious) {
    tx.create(brandLogoVersionRef(companyId, previous.fileId), versionDoc(companyId, previous, 'adopted', null));
  }
  if (change.kind === 'new') {
    tx.create(brandLogoVersionRef(companyId, change.brandLogo.fileId), versionDoc(companyId, change.brandLogo, change.source, actor));
  }
  if (change.kind === 'clear') return { brandLogo: null, logoURL: FieldValue.delete() };
  return { brandLogo: change.brandLogo, logoURL: buildProxyUrl(change.brandLogo.storagePath) };
}

/** Το νέο τρέχον μιας αλλαγής (για Ιστορικό και απάντηση). */
export const brandLogoAfter = (change: BrandLogoChange): CompanyBrandLogo | null =>
  change.kind === 'clear' ? null : change.brandLogo;

/** Η γραμμή Ιστορικού — τι άλλαξε, από ποιον. Αποτυχία Ιστορικού δεν ακυρώνει την αλλαγή (ADR-195). */
export async function recordBrandLogoChange(
  companyId: string, previous: CompanyBrandLogo | null, next: CompanyBrandLogo | null, actor: ResolvedPerformer,
): Promise<void> {
  try {
    await EntityAuditService.recordChange({
      entityType: ENTITY_TYPES.COMPANY,
      entityId: companyId,
      entityName: null,
      action: 'updated',
      changes: [{ field: 'brandLogo', oldValue: previous?.fileId ?? null, newValue: next?.fileId ?? null, label: 'brandLogo' }],
      ...auditActorOf(actor),
      companyId,
    });
  } catch (error) {
    logger.warn('Brand logo audit failed', { companyId, error: error instanceof Error ? error.message : String(error) });
  }
}

/**
 * Μία αλλαγή σε δική της συναλλαγή (ανέβασμα · αφαίρεση · επαναφορά). `null` ⇒ ο χώρος δεν υπάρχει.
 * `guard`: κρίση μέσα στη συναλλαγή πάνω στο τρέχον — `false` ⇒ καμία εγγραφή (π.χ. «ήδη τρέχον»).
 */
export async function applyBrandLogoChange(
  companyId: string, change: BrandLogoChange, actor: ResolvedPerformer,
  guard: (previous: CompanyBrandLogo | null) => boolean = () => true,
): Promise<{ readonly previous: CompanyBrandLogo | null; readonly written: boolean } | null> {
  return getAdminFirestore().runTransaction(async (tx) => {
    const snapshot = await tx.get(companyRef(companyId));
    if (!snapshot.exists) return null;
    const swap = await prepareBrandLogoSwap(tx, companyId, snapshot.data());
    if (!guard(swap.previous)) return { previous: swap.previous, written: false };
    const fields = writeBrandLogoSwap(tx, swap, change, actor);
    tx.update(companyRef(companyId), { ...fields, updatedAt: FieldValue.serverTimestamp(), ...performerStamp(actor) });
    return { previous: swap.previous, written: true };
  });
}

/**
 * **Ορισμός λογοτύπου** από ανέβασμα. Ίδια bytes με το τρέχον ⇒ το τρέχον, χωρίς νέα εγγραφή· ίδια με έκδοση του
 * ιστορικού ⇒ εκείνη γίνεται τρέχον (ADR-951 §4.6), χωρίς νέο asset.
 */
export async function setCompanyBrandLogo(
  companyId: string, input: Buffer, performer: AuditPerformer,
): Promise<SetBrandLogoOutcome> {
  const staged = await stageBrandLogo(companyId, input, performer);
  if (staged.kind === 'refused' || staged.kind === 'absent') return staged;
  const change = brandLogoChangeOf(staged, 'upload');
  if (change === null) return { kind: 'set', brandLogo: staged.brandLogo };
  const actor = await resolvePerformer(performer);
  const applied = await applyBrandLogoChange(companyId, change, actor, (previous) => previous?.fileId !== staged.brandLogo.fileId);
  if (applied === null) return { kind: 'absent' };
  if (applied.written) await recordBrandLogoChange(companyId, applied.previous, staged.brandLogo, actor);
  logger.info('Brand logo set', { companyId, fileId: staged.brandLogo.fileId, change: change.kind, written: applied.written });
  return { kind: 'set', brandLogo: staged.brandLogo };
}

/** **Αφαίρεση λογοτύπου** — μόνο ο δείκτης· τα bytes και η έκδοση μένουν (επαναφέρεται). */
export async function clearCompanyBrandLogo(companyId: string, performer: AuditPerformer): Promise<ClearBrandLogoOutcome> {
  const actor = await resolvePerformer(performer);
  const applied = await applyBrandLogoChange(companyId, { kind: 'clear' }, actor);
  if (applied === null) return { kind: 'absent' };
  if (applied.previous !== null) await recordBrandLogoChange(companyId, applied.previous, null, actor);
  return { kind: 'cleared' };
}
