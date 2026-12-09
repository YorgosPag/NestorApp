/**
 * 🛡️ DELETION GUARD — Core Engine
 *
 * Checks entity dependencies before deletion (BLOCK strategy).
 * If dependencies exist → deletion is refused.
 * If no dependencies → deletes the document and records audit trail.
 *
 * All queries are tenant-isolated (companyId filter).
 * Dependency checks run in parallel for performance.
 *
 * @module lib/firestore/deletion-guard
 * @enterprise ADR-226 — Deletion Guard (Phase 1)
 */

import 'server-only';

import {
  DELETION_REGISTRY,
  getEntityCollection,
  type EntityType,
  type DependencyDef,
  type CascadeDependencyDef,
  type DependencyCheckResult,
} from '@/config/deletion-registry';
import { EntityAuditService } from '@/services/entity-audit.service';
import { COLLECTIONS } from '@/config/firestore-collections';
import { isFileHeld } from '@/services/file-record/file-purge-helpers';
import { ApiError } from '@/lib/api/ApiErrorHandler';
import { createModuleLogger } from '@/lib/telemetry';
import { getErrorMessage } from '@/lib/error-utils';
import { tenantScopedDependencyQuery } from './dependency-tenant-scope';
import { getArchiveConfig, isSoftDeletableEntity } from './soft-delete-config';
import {
  MAX_PREVIEW_IDS,
  conditionalBlockMessage,
  summarizeDependencyCheck,
  toDependencyOutcome,
  unavailableDependencyOutcome,
} from './deletion-common';
import { deletionProtectionMessage, hasDeletionProtections } from './deletion-protections';
import {
  executeStorageCleanup,
  type StorageCleanupResult,
} from './deletion-storage-cleanup';

const logger = createModuleLogger('DeletionGuard');

// ============================================================================
// DEPENDENCY CHECK
// ============================================================================

/**
 * Check all dependencies for an entity before deletion.
 *
 * Runs all dependency queries in parallel via Promise.all.
 * Each query is tenant-isolated with companyId filter.
 *
 * @param db - Firestore Admin instance
 * @param entityType - Type of entity to check
 * @param entityId - Document ID of the entity
 * @param companyId - Tenant ID for isolation
 * @returns Dependency check result with blocking details
 */
export async function checkDeletionDependencies(
  db: FirebaseFirestore.Firestore,
  entityType: EntityType,
  entityId: string,
  companyId: string
): Promise<DependencyCheckResult> {
  const config = DELETION_REGISTRY[entityType];

  // ── Conditional block / protection check (e.g., sold parking/storage · workspace self-contact) ──
  if (config.conditionalBlock || hasDeletionProtections(entityType)) {
    const entityCollection = getEntityCollection(entityType);
    const entityDoc = await db.collection(entityCollection).doc(entityId).get();

    // Οι κανόνες ζουν μία φορά (`deletion-common` · `deletion-protections`): τους ρωτά και η αρχειοθέτηση.
    const blockedMessage = entityDoc.exists
      ? (await deletionProtectionMessage(db, entityType, entityId, entityDoc.data()))
        ?? conditionalBlockMessage(entityType, entityDoc.data())
      : null;

    if (blockedMessage !== null) {
      return {
        allowed: false,
        dependencies: [],
        totalDependents: 0,
        message: blockedMessage,
      };
    }
  }

  // ── Parallel dependency queries ──
  const results = await Promise.all(
    config.dependencies.map((dep) => checkSingleDependency(db, dep, entityId, companyId))
  );

  // ── Aggregate results ──
  // Ο μηχανισμός (τι μπλοκάρει, πώς μετριέται) ζει μία φορά στο
  // `deletion-common`· εδώ μένει μόνο το λεξιλόγιο της διαγραφής.
  return summarizeDependencyCheck(results, {
    allowed: 'Δεν υπάρχουν εξαρτήσεις. Η διαγραφή επιτρέπεται.',
    blocked: (total, labels) =>
      `Η διαγραφή αποκλείεται. Υπάρχουν ${total} εξαρτώμενες εγγραφές: ${labels}. Διαγράψτε τες πρώτα.`,
    unavailable: (labels) =>
      `Η διαγραφή αποκλείεται λόγω σφάλματος ελέγχου εξαρτήσεων: ${labels}. Δοκιμάστε ξανά.`,
  });
}

/**
 * Προσφέρεται η αρχειοθέτηση ως έξοδος από αυτό το μπλοκάρισμα; (ADR-329 §3.9)
 *
 * Ναι **μόνο** όταν μπλοκάρουν μετρημένες αναφορές και η οντότητα έχει αρχείο. Όχι όταν:
 * - ο αποκλεισμός είναι υπό όρο (π.χ. αγοραστής) — εκεί η έξοδος είναι να λυθεί η συναλλαγή·
 * - ο έλεγχος **απέτυχε** (`count: -1`) — «δεν ξέρω» δεν είναι λόγος απόσυρσης.
 */
export function isArchiveOffered(entityType: EntityType, check: DependencyCheckResult): boolean {
  if (check.allowed || check.totalDependents <= 0) return false;
  return isSoftDeletableEntity(entityType) && getArchiveConfig(entityType) !== undefined;
}

/**
 * Αρνείται τη διαγραφή όταν κάτι την μπλοκάρει — η **μία** άρνηση που βλέπει ο πελάτης.
 *
 * Την καλούν η οριστική διαγραφή **και** όποια διαδρομή αρνείται ήδη την είσοδο στον κάδο
 * (π.χ. `DELETE /api/properties/[id]`): ίδιος κωδικός, ίδιο μήνυμα, και στο σώμα το αν
 * προσφέρεται αρχειοθέτηση.
 *
 * @throws ApiError(409, 'DELETION_BLOCKED')
 */
export async function assertDeletionAllowed(
  db: FirebaseFirestore.Firestore,
  entityType: EntityType,
  entityId: string,
  companyId: string,
): Promise<void> {
  const check = await checkDeletionDependencies(db, entityType, entityId, companyId);

  if (!check.allowed) {
    throw new ApiError(409, check.message, 'DELETION_BLOCKED', {
      archivable: isArchiveOffered(entityType, check),
    });
  }
}

// ============================================================================
// CASCADE DELETIONS (Junction Records)
// ============================================================================

/** Result of cascade deletion for audit purposes */
interface CascadeDeletionDetail {
  collection: string;
  count: number;
  documentIds: string[];
}

/** Firestore batch write limit (using 450 for safety margin) */
const BATCH_SIZE = 450;

type CascadeDocument = FirebaseFirestore.QueryDocumentSnapshot;

/**
 * 🔒 **ΦΥΛΑΞΗ ΑΝΑ ΣΥΛΛΟΓΗ, ΟΧΙ ΑΝΑ ΓΡΑΜΜΗ ΜΗΤΡΩΟΥ** (ADR-864 §21 — σιωπηλή δέσμευση).
 * Η οριστική διαγραφή οντότητας **δεν** σβήνει αρχείο σε δέσμευση: το αρχείο μένει
 * (Google Vault: *«the file isn't purged»*) και τα bytes του τα αρνείται η πλατφόρμα
 * (GCS `temporaryHold`). Κλειδωμένο στη **συλλογή**: νέα γραμμή `FILES` στο
 * `deletion-registry.ts` καλύπτεται χωρίς να θυμηθεί κανείς σημαία.
 */
const CASCADE_PRESERVATION: Readonly<Record<string, (data: FirebaseFirestore.DocumentData) => boolean>> = {
  [COLLECTIONS.FILES]: (data) => isFileHeld(data),
};

/** Τα έγγραφα που επιτρέπεται να σβηστούν — όσα φυλάσσονται μένουν, με ίχνος στο log. */
function deletableCascadeDocs(
  dep: CascadeDependencyDef,
  docs: readonly CascadeDocument[],
  entityId: string,
): CascadeDocument[] {
  const preserved = CASCADE_PRESERVATION[dep.collection];
  if (preserved === undefined) return [...docs];
  const deletable = docs.filter((doc) => !preserved(doc.data()));
  if (deletable.length < docs.length) {
    logger.info(`[DeletionGuard] Preserved ${docs.length - deletable.length} held docs in ${dep.collection}`, { entityId });
  }
  return deletable;
}

/** Batched delete in chunks of BATCH_SIZE */
async function deleteInBatches(db: FirebaseFirestore.Firestore, docs: readonly CascadeDocument[]): Promise<void> {
  for (let i = 0; i < docs.length; i += BATCH_SIZE) {
    const batch = db.batch();
    for (const doc of docs.slice(i, i + BATCH_SIZE)) batch.delete(doc.ref);
    await batch.commit();
  }
}

/** Το ερώτημα μιας εξάρτησης — subcollection και φίλτρο μισθωτή λύνονται μαζί (ADR-742 §7novies). */
function cascadeQuery(
  db: FirebaseFirestore.Firestore,
  dep: CascadeDependencyDef,
  entityId: string,
  companyId: string,
): FirebaseFirestore.Query {
  const query = tenantScopedDependencyQuery(db, dep.collection, dep, companyId);
  return dep.queryType === 'array-contains'
    ? query.where(dep.foreignKey, 'array-contains', entityId)
    : query.where(dep.foreignKey, '==', entityId);
}

/**
 * Auto-delete junction records before blocking dependency check.
 *
 * Cascade dependencies are "owned" records (e.g., contact_relationships,
 * contact_links) that should be cleaned up automatically when the parent
 * entity is deleted — NOT blocking records like opportunities or units.
 *
 * @param db - Firestore Admin instance
 * @param cascadeDeps - Cascade dependency definitions
 * @param entityId - ID of the entity being deleted
 * @param companyId - Tenant ID (used only if skipCompanyFilter is false)
 * @returns Total deleted count and per-collection details
 */
async function executeCascadeDeletions(
  db: FirebaseFirestore.Firestore,
  cascadeDeps: readonly CascadeDependencyDef[],
  entityId: string,
  companyId: string
): Promise<{ totalDeleted: number; details: CascadeDeletionDetail[] }> {
  const details: CascadeDeletionDetail[] = [];
  let totalDeleted = 0;

  for (const dep of cascadeDeps) {
    try {
      const snapshot = await cascadeQuery(db, dep, entityId, companyId).get();
      const docs = deletableCascadeDocs(dep, snapshot.docs, entityId);
      if (docs.length === 0) continue;

      await deleteInBatches(db, docs);

      details.push({
        collection: dep.collection,
        count: docs.length,
        documentIds: docs.map((doc) => doc.id).slice(0, MAX_PREVIEW_IDS),
      });
      totalDeleted += docs.length;

      logger.info(`[DeletionGuard] Cascade deleted ${docs.length} docs from ${dep.collection}`, {
        foreignKey: dep.foreignKey,
        entityId,
      });
    } catch (err) {
      logger.error(`[DeletionGuard] Cascade deletion failed for ${dep.collection}.${dep.foreignKey}`, {
        error: getErrorMessage(err),
        entityId,
      });
      // On cascade failure → throw to prevent orphan parent deletion
      throw new ApiError(
        500,
        `Αποτυχία cascade διαγραφής στο ${dep.collection}. Η διαγραφή ακυρώθηκε.`,
        'CASCADE_DELETION_FAILED'
      );
    }
  }

  return { totalDeleted, details };
}

// ============================================================================
// EXECUTE DELETION
// ============================================================================

export interface ExecuteDeletionOptions {
  /**
   * Optional **transactional commit** — replaces the plain `docRef.delete()` (mirror of
   * `EntityCreationParams.commit`). For entities whose removal must be atomic with an
   * invariant (the floor stack): the caller deletes `ref` inside its own transaction.
   * Throwing aborts the deletion — the entity stays, and no audit row is written.
   */
  readonly commit?: (ref: FirebaseFirestore.DocumentReference) => Promise<void>;
}

/**
 * Execute a guarded deletion: check dependencies, cascade junctions, delete, audit.
 *
 * Flow: CHECK BLOCKING → CASCADE JUNCTIONS → DELETE ENTITY → AUDIT
 *
 * @param db - Firestore Admin instance
 * @param entityType - Type of entity to delete
 * @param entityId - Document ID
 * @param deletedBy - UID of the user performing deletion
 * @param companyId - Tenant ID
 * @returns Success result
 * @throws ApiError(409) if dependencies block deletion
 * @throws ApiError(404) if entity not found
 * @throws ApiError(500) if cascade deletion fails
 */
export async function executeDeletion(
  db: FirebaseFirestore.Firestore,
  entityType: EntityType,
  entityId: string,
  deletedBy: string,
  companyId: string,
  options: ExecuteDeletionOptions = {},
): Promise<{ success: true; entityId: string }> {
  const config = DELETION_REGISTRY[entityType];

  // ADR-963 §4.5.1: ο τραπεζικός λογαριασμός ΔΕΝ διαγράφεται από εδώ — η ταυτότητα ζει σε υποσυλλογή επαφής (το
  // `getEntityCollection` δίνει μόνο τον ρόλο του Λογιστικού). Η διαγραφή του έχει τον δικό της ΕΝΑ γραφέα, σε μία
  // συναλλαγή: `server/banking/bank-account-removal.server.ts` (`POST /api/accounting/bank-accounts/{id}/removal`).
  if (entityType === 'bank-account') {
    throw new ApiError(405, 'Bank accounts are deactivated, never hard-deleted', 'DELETION_NOT_SUPPORTED');
  }

  // ── Step 1: Check blocking dependencies ──
  await assertDeletionAllowed(db, entityType, entityId, companyId);

  // ── Step 2: Read entity for audit snapshot ──
  const entityCollection = getEntityCollection(entityType);
  const docRef = db.collection(entityCollection).doc(entityId);
  const docSnap = await docRef.get();

  if (!docSnap.exists) {
    throw new ApiError(404, `Το ${entityType} με ID ${entityId} δεν βρέθηκε.`, 'ENTITY_NOT_FOUND');
  }

  const entityData = docSnap.data() ?? {};

  // ── Step 3: Cascade delete junction records (if any) ──
  let cascadeResult: { totalDeleted: number; details: CascadeDeletionDetail[] } | null = null;

  if (config.cascadeDependencies && config.cascadeDependencies.length > 0) {
    cascadeResult = await executeCascadeDeletions(db, config.cascadeDependencies, entityId, companyId);
  }

  // ── Step 3b: Storage prefix cleanup (best-effort, non-blocking) ──
  let storageResult: StorageCleanupResult | null = null;

  if (config.storageCleanup && config.storageCleanup.length > 0) {
    storageResult = await executeStorageCleanup(config.storageCleanup, entityId, companyId);
  }

  // ── Step 4: Delete entity document ──
  if (options.commit) {
    await options.commit(docRef);
  } else {
    await docRef.delete();
  }

  logger.info(`[DeletionGuard] Deleted ${entityType}/${entityId}`, {
    entityType,
    entityId,
    companyId,
    deletedBy,
    cascadeDeleted: cascadeResult?.totalDeleted ?? 0,
    storageDeleted: storageResult?.totalDeleted ?? 0,
  });

  // ── Step 5: Audit trail (fire-and-forget) ──
  const auditChanges: Array<{ field: string; oldValue: string | null; newValue: string | null; label: string }> = [
    {
      field: '_snapshot',
      oldValue: JSON.stringify(entityData),
      newValue: null,
      label: '_snapshot',
    },
  ];

  // Add cascade info to audit if any records were auto-deleted
  if (cascadeResult && cascadeResult.totalDeleted > 0) {
    auditChanges.push({
      field: '_cascade_deletions',
      oldValue: JSON.stringify(cascadeResult.details),
      newValue: null,
      label: '_cascade_deletions',
    });
  }

  // Storage cleanup summary (attempted prefixes, even if 0 files)
  if (storageResult && storageResult.details.length > 0) {
    auditChanges.push({
      field: '_storage_cleanup',
      oldValue: JSON.stringify(storageResult.details),
      newValue: null,
      label: '_storage_cleanup',
    });
  }

  EntityAuditService.recordChange({
    entityType,
    entityId,
    entityName: extractEntityName(entityData),
    action: 'deleted',
    changes: auditChanges,
    performedBy: deletedBy,
    performedByName: null,
    companyId,
  }).catch((err) => {
    logger.error('[DeletionGuard] Audit trail failed (non-blocking)', {
      entityType,
      entityId,
      error: getErrorMessage(err),
    });
  });

  return { success: true, entityId };
}

// ============================================================================
// INTERNAL HELPERS
// ============================================================================

/**
 * Query a single dependency collection for blocking records.
 */
/**
 * Το ΕΝΑ ερώτημα «ποιος αναφέρει αυτή την οντότητα;» μιας εξάρτησης — το ρωτούν ο έλεγχος εδώ **και** όποιος
 * γραφέας χρειάζεται την ίδια απάντηση μέσα σε δική του συναλλαγή (π.χ. διαγραφή τραπεζικού λογαριασμού, ADR-963
 * §4.5.1). Χωρίς `limit`: το ορίζει ο καλών.
 */
export function dependencyQuery(
  db: FirebaseFirestore.Firestore,
  dep: DependencyDef,
  entityId: string,
  companyId: string
): FirebaseFirestore.Query {
  // Tenant isolation — skip only for collections without companyId
  // (e.g. accounting_invoices). Ο κανόνας ζει μία φορά: ADR-742 §7novies.
  const query = tenantScopedDependencyQuery(db, dep.collection, dep, companyId);

  // Apply optional normalizer: some foreign keys may be stored as a different
  // type in Firestore (e.g., legacy numeric projectId as number vs string).
  // Firestore uses strict type matching — string '123' ≠ number 123.
  const queryValue: string | number = dep.valueNormalizer ? dep.valueNormalizer(entityId) : entityId;

  return dep.queryType === 'array-contains'
    ? query.where(dep.foreignKey, 'array-contains', queryValue)
    : query.where(dep.foreignKey, '==', queryValue);
}

async function checkSingleDependency(
  db: FirebaseFirestore.Firestore,
  dep: DependencyDef,
  entityId: string,
  companyId: string
): Promise<DependencyCheckResult['dependencies'][number]> {
  try {
    // Limit to MAX_PREVIEW_IDS + 1 to know if there are more
    const snapshot = await dependencyQuery(db, dep, entityId, companyId).limit(MAX_PREVIEW_IDS + 1).get();

    return toDependencyOutcome(dep, snapshot);
  } catch (err) {
    logger.error(`[DeletionGuard] Failed to check dependency ${dep.collection}.${dep.foreignKey}`, {
      error: getErrorMessage(err),
      entityId,
      companyId,
    });
    // On query failure → treat as blocking (safe default)
    return unavailableDependencyOutcome(dep);
  }
}

/**
 * Extract a display name from entity data for audit trail.
 */
function extractEntityName(data: Record<string, unknown>): string | null {
  // Try common name fields
  if (typeof data.name === 'string') return data.name;
  if (typeof data.displayName === 'string') return data.displayName;

  // Contact-specific: firstName + lastName
  if (typeof data.firstName === 'string' || typeof data.lastName === 'string') {
    return [data.firstName, data.lastName].filter(Boolean).join(' ') || null;
  }

  return null;
}
