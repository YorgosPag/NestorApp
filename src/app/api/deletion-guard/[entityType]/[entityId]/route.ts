/**
 * 🛡️ Deletion Guard Preview API
 *
 * GET /api/deletion-guard/{entityType}/{entityId}
 *
 * Returns dependency check for an entity — used by the frontend
 * to show a "blocked" dialog or confirm deletion.
 *
 * Permission: same delete permission as the entity's own DELETE endpoint.
 *
 * @module api/deletion-guard/[entityType]/[entityId]
 * @enterprise ADR-226 — Deletion Guard (Phase 1)
 */

import { NextRequest } from 'next/server';
import { withAuth } from '@/lib/auth';
import type { AuthContext, PermissionCache, PermissionId } from '@/lib/auth';
import { hasPermission } from '@/lib/auth/permissions';
import { withStandardRateLimit } from '@/lib/middleware/with-rate-limit';
import { requireAdminFirestore } from '@/lib/api/admin-db';
import { extractSegmentFromEnd } from '@/lib/api/route-helpers';
import { projectOfBuilding, scopeOf } from '@/lib/auth/resource-project';
import { isPayloadOwnedByCompany } from '@/lib/auth/tenant-ownership';
import { checkDeletionDependencies, isArchiveOffered } from '@/lib/firestore/deletion-guard';
import {
  isDeletableEntityType,
  DELETION_REGISTRY,
  getEntityCollection,
  type EntityType,
  type DependencyCheckResult,
} from '@/config/deletion-registry';
import { ApiError, apiSuccess, type ApiSuccessResponse } from '@/lib/api/ApiErrorHandler';
import { createModuleLogger } from '@/lib/telemetry';
import { readCompanyBankAccounts } from '@/server/banking/bank-account-invoice-role.server';

const logger = createModuleLogger('DeletionGuardRoute');

// ============================================================================
// PERMISSION MAP — entityType → required delete permission
// ============================================================================

const ENTITY_PERMISSION_MAP: Record<EntityType, PermissionId> = {
  contact: 'crm:contacts:delete',
  property: 'properties:properties:delete',
  floor: 'projects:floors:delete',
  project: 'projects:projects:delete',
  building: 'buildings:buildings:delete',
  company: 'projects:projects:delete',
  parking: 'units:units:delete',
  storage: 'units:units:delete',
  // ADR-963 §4.5: η ταυτότητα του λογαριασμού ανήκει στην επαφή — ίδιο δικαίωμα με τη διαγραφή επαφής.
  'bank-account': 'crm:contacts:delete',
};

// ============================================================================
// VISIBILITY — ανύπαρκτο και ξένο απαντούν το ΙΔΙΟ (ADR-951 §4.10)
// ============================================================================

/**
 * Πριν, η προεπισκόπηση διάβαζε το έγγραφο με σκέτο id: «προστατευμένο» για ξένη επαφή του χώρου, «επιτρέπεται» για
 * ανύπαρκτη ⇒ μαντείο ύπαρξης. Η `company` είναι το ίδιο το έγγραφο του χώρου (δεν φέρει `companyId`): δική σου
 * μόνο όταν είναι ο ενεργός χώρος. Ο super admin διαβάζει και ξένους χώρους, όπως στο `softDelete`.
 */
async function assertGuardTargetVisible(
  db: FirebaseFirestore.Firestore,
  entityType: EntityType,
  entityId: string,
  companyId: string,
  isSuperAdmin: boolean,
): Promise<void> {
  if (entityType === 'bank-account') {
    // ADR-963 §4.1: ο λογαριασμός της εταιρείας = η προβολή (επαφή του χώρου ⨝ ρόλος) — ΕΝΑ κριτήριο με το Λογιστικό.
    const visible = (await readCompanyBankAccounts(db, companyId)).some((account) => account.accountId === entityId);
    if (!visible) throw new ApiError(404, `${entityType} not found`, 'NOT_FOUND');
    return;
  }
  const snap = await db.collection(getEntityCollection(entityType)).doc(entityId).get();
  const owned = entityType === 'company'
    ? entityId === companyId
    : isPayloadOwnedByCompany(snap.data(), companyId);
  if (!snap.exists || (!isSuperAdmin && !owned)) {
    throw new ApiError(404, `${entityType} not found`, 'NOT_FOUND');
  }
}

// ============================================================================
// GET — Preview dependency check
// ============================================================================

export const GET = withStandardRateLimit(
  withAuth<ApiSuccessResponse<DependencyCheckResult>>(
    async (
      request: NextRequest,
      ctx: AuthContext,
      cache: PermissionCache
    ) => {
      const db = requireAdminFirestore();

      // ── Extract route params from URL: /api/deletion-guard/{entityType}/{entityId} ──
      const entityTypeParam = extractSegmentFromEnd(request.url, 1);
      const entityId = extractSegmentFromEnd(request.url, 0);

      if (!entityTypeParam || !entityId) {
        throw new ApiError(400, 'Missing entityType or entityId', 'INVALID_PARAMS');
      }

      if (!isDeletableEntityType(entityTypeParam)) {
        // The accepted list is read from the registry, not hand-written: the
        // literal here said "unit" while the registry has said "property" for
        // as long as it has existed, so the error told the caller to send a
        // value the route would reject.
        throw new ApiError(
          400,
          `Μη έγκυρος τύπος entity: ${entityTypeParam}. Αποδεκτοί: ${Object.keys(DELETION_REGISTRY).join(', ')}`,
          'INVALID_ENTITY_TYPE'
        );
      }

      const entityType: EntityType = entityTypeParam;

      // ── Permission check — require the matching delete permission ──
      const requiredPermission = ENTITY_PERMISSION_MAP[entityType];
      // ADR-926 Κ3 — η προεπισκόπηση πριν τον κάδο κρίνεται με την ίδια απάντηση που θα δώσει η ίδια η διαγραφή.
      const scope = entityType === 'building'
        ? scopeOf(await projectOfBuilding(ctx, entityId, '/api/deletion-guard'))
        : {};
      const permitted = await hasPermission(ctx, requiredPermission, scope, cache);

      if (!permitted) {
        throw new ApiError(403, 'Permission denied', 'FORBIDDEN');
      }

      // ── Run dependency check ──
      const { companyId } = ctx;

      // ADR-951 §4.10 — ΕΝΑ «δεν βρέθηκε» για ανύπαρκτο και ξένο (ADR-742 §7decies.4), πριν από κάθε κρίση.
      await assertGuardTargetVisible(db, entityType, entityId, companyId, ctx.globalRole === 'super_admin');

      logger.info(`[DeletionGuard] Checking ${entityType}/${entityId}`, {
        entityType,
        entityId,
        userId: ctx.uid,
        companyId,
      });

      const check = await checkDeletionDependencies(db, entityType, entityId, companyId);
      // ADR-329 §3.9: ο διακομιστής λέει αν υπάρχει έξοδος προς το αρχείο — η οθόνη δεν μαντεύει.
      const result: DependencyCheckResult = {
        ...check,
        archivable: isArchiveOffered(entityType, check),
      };

      return apiSuccess(result, result.message);
    }
  )
);
