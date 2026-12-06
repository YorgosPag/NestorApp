import { z } from 'zod';
import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/lib/auth';
import type { AuthContext, PermissionCache } from '@/lib/auth';
import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { isRoleBypass } from '@/lib/auth/roles';
import { isPayloadOwnedByCompany } from '@/lib/auth/tenant-ownership';
import { resolveTenantListScopeFromUrl, tenantScopeLabel } from '@/lib/auth/tenant-scope';
import { tenantScopedCollection } from '@/lib/firestore/tenant-scoped-query';
import { COLLECTIONS } from '@/config/firestore-collections';
import { FIELDS } from '@/config/firestore-field-constants';
import type { Storage, StorageType } from '@/types/storage/contracts';
import { ApiError, apiSuccess, type ApiSuccessResponse } from '@/lib/api/ApiErrorHandler';
import { asApiError } from '@/lib/api/api-error-types';
import { resolveNewSpaceAnchor } from '@/lib/api/space-building-project-guard';
import { withStandardRateLimit } from '@/lib/middleware/with-rate-limit';
import { createModuleLogger } from '@/lib/telemetry';
import { createEntity } from '@/lib/firestore/entity-creation.service';
import {
  SPACE_COMMON_CREATE_FIELDS,
  mapCommonSpaceCreateFields,
} from '@/lib/api/space-entity-fields';
import { mapStorageDoc, isValidStorageType } from '@/lib/firestore-mappers';
import { resolveHostedFloorForCreate } from '@/lib/floor/host-floor.server';
import { getErrorMessage } from '@/lib/error-utils';
import { safeParseBody } from '@/lib/validation/shared-schemas';
import type { StoragesApiData } from '@/types/api/building-spaces.api.types';
import { isTrashed } from '@/lib/firestore/trashed-status';

// ADR-696 + ADR-742 §7undecies — βλ. `parking/route.ts`: τα κοινά πεδία των δύο
// «χώρων» ζουν πλέον στον SSoT. Ιδιαίτερα των storages: `floorId`, `building`.
const CreateStorageSchema = z.object({
  name: z.string().min(1).max(200),
  building: z.string().max(200).optional(),
  ...SPACE_COMMON_CREATE_FIELDS,
});

const logger = createModuleLogger('StoragesRoute');

/** Το μονοπάτι όπως καταγράφεται στο ίχνος ελέγχου μιας άρνησης γονέα. */
const STORAGES_PATH = '/api/storages';

// ============================================================================
// 🏢 ENTERPRISE: Admin SDK Storages Endpoint
// ============================================================================
//
// ARCHITECTURE DECISION:
// Χρησιμοποιεί Admin SDK (server-side) αντί για Client SDK
//
// ΑΙΤΙΟΛΟΓΗΣΗ:
// 1. Τα Firestore Security Rules απαιτούν authentication (request.auth != null)
// 2. Το Client SDK στον server ΔΕΝ έχει authentication context
// 3. Μόνο το Admin SDK μπορεί να παρακάμψει τα security rules
//
// PATTERN: Data Mapper Pattern (Enterprise)
// - Separates domain model from persistence model
// - Type-safe transformation from Firestore to TypeScript
// - Validation at the boundary
//
// ============================================================================
// DATA MAPPER — Centralized in @/lib/firestore-mappers (SSoT)
// ============================================================================

// ============================================================================
// RESPONSE TYPES (Type-safe withAuth) - CANONICAL FORMAT
// ============================================================================

/**
 * 🏢 ENTERPRISE CANONICAL FORMAT: { success, data: T }
 * Required by enterprise-api-client for proper response handling
 */
interface StoragesData {
  storages: Storage[];
  count: number;
  cached: boolean;
  projectId?: string;
}

interface StoragesResponse {
  success: boolean;
  data?: StoragesData;
  error?: string;
  details?: string;
}

// ============================================================================
// API HANDLER
// ============================================================================

/**
 * GET /api/storages
 *
 * List storage spaces (optionally filtered by projectId).
 *
 * 🔒 SECURITY: Protected with RBAC (AUTHZ Phase 2)
 * - Permission: units:units:view
 * - Tenant Isolation: Filters storages by user's companyId through projects
 * @rateLimit STANDARD (60 req/min) - CRUD
 */
export const GET = withStandardRateLimit(
  async (request: NextRequest) => {
  const handler = withAuth<StoragesResponse>(
    async (req: NextRequest, ctx: AuthContext, _cache: PermissionCache): Promise<NextResponse<StoragesResponse>> => {
      return handleGetStorages(req, ctx);
    },
    { permissions: 'units:units:view' }
  );

  return handler(request);
  }
);

async function handleGetStorages(request: NextRequest, ctx: AuthContext): Promise<NextResponse<StoragesResponse>> {
  logger.info('Loading storages', { email: ctx.email, companyId: ctx.companyId });
  try {
    // 🏗️ ENTERPRISE: Extract query parameters for filtering
    const { searchParams } = new URL(request.url);
    const requestedProjectId = searchParams.get('projectId');
    const requestedBuildingId = searchParams.get('buildingId');

    // =========================================================================
    // STEP 1: Fetch storages from Firestore (TENANT FILTERED)
    // =========================================================================

    let snapshot;

    if (requestedBuildingId) {
      // 🏢 ENTERPRISE: Query by buildingId — tenant isolation via companyId in-memory filter
      logger.info('Querying storages for building', { buildingId: requestedBuildingId });
      snapshot = await getAdminFirestore()
        .collection(COLLECTIONS.STORAGE)
        .where(FIELDS.BUILDING_ID, '==', requestedBuildingId)
        .get();
    } else if (requestedProjectId) {
      // Validate projectId belongs to user's company
      const projectsSnapshot = await getAdminFirestore()
        .collection(COLLECTIONS.PROJECTS)
        .where(FIELDS.COMPANY_ID, '==', ctx.companyId)
        .get();
      const authorizedProjectIds = new Set(projectsSnapshot.docs.map(doc => doc.id));

      if (!authorizedProjectIds.has(requestedProjectId)) {
        logger.warn('TENANT ISOLATION: Unauthorized project access attempt', { userId: ctx.uid, projectId: requestedProjectId });
        return NextResponse.json({
          success: false,
          error: 'Project not found or access denied',
          details: 'The requested project does not belong to your organization'
        }, { status: 403 });
      }

      logger.info('Querying storages for project', { projectId: requestedProjectId });
      snapshot = await getAdminFirestore()
        .collection(COLLECTIONS.STORAGE)
        .where(FIELDS.PROJECT_ID, '==', requestedProjectId)
        .get();
    } else {
      // 🔒 ADR-702 §10 — ΕΝΑΣ κλάδος για όλους: η εμβέλεια από το SSoT, όχι από `if (super_admin)`.
      // Ο super_admin μέσα σε `/o/<εταιρεία>` βλέπει ΜΟΝΟ εκείνη (ADR-232 καθολική όψη: μόνο χωρίς χώρο).
      const scope = resolveTenantListScopeFromUrl(request.url, ctx);
      logger.info('Querying storages in scope', { scope: tenantScopeLabel(scope) });
      snapshot = await tenantScopedCollection(COLLECTIONS.STORAGE, scope).get();
    }

    // =========================================================================
    // STEP 2: Map and filter storages (TENANT ISOLATION)
    // =========================================================================
    const allStorages: Storage[] = [];

    snapshot.docs.forEach(doc => {
      const mapped = mapStorageDoc(doc.id, doc.data() as Record<string, unknown>);
      // ADR-281: Exclude soft-deleted records from normal list
      if (!isTrashed(mapped)) {
        allStorages.push(mapped);
      }
    });

    // 🏢 ENTERPRISE: Tenant isolation — filter by companyId for buildingId queries.
    //
    // 🔴 ADR-742 §4 — το `!s.companyId ||` **παρέκαμπτε επίτηδες** το φίλτρο για
    // αποθήκες χωρίς tenant: τις έβλεπε **οποιοσδήποτε**. Το κενό δεν είναι
    // tenant, είναι απουσία tenant. Ο υπεργραφέας συνεχίζει να τις βλέπει, αλλά
    // επειδή το **δηλώνει** ο ρόλος του, όχι επειδή διαρρέουν.
    const storages = requestedBuildingId
      ? allStorages.filter(
          (s) => isRoleBypass(ctx.globalRole) || isPayloadOwnedByCompany(s, ctx.companyId),
        )
      : allStorages;

    logger.info('Found storages', { count: storages.length });

    // =========================================================================
    // STEP 3: Return tenant-filtered results (CANONICAL FORMAT)
    // =========================================================================
    return NextResponse.json({
      success: true,
      data: {
        storages,
        count: storages.length,
        cached: false,
        projectId: requestedProjectId || undefined,
      } satisfies StoragesApiData,
    });

  } catch (error) {
    logger.error('Error fetching storages', { error: getErrorMessage(error) });

    return NextResponse.json({
      success: false,
      error: 'Failed to fetch storages',
      details: getErrorMessage(error)
    }, { status: 500 });
  }
}

// ============================================================================
// POST — Create Storage Unit via Admin SDK
// ============================================================================

interface StorageCreatePayload {
  name: string;
  /** Optional — storage can exist without building link */
  buildingId?: string;
  type?: StorageType;
  operationalStatus?: Storage['operationalStatus'];
  /** ADR-903 §6 — ο όροφος που φιλοξενεί την αποθήκη· `floor`/`floorKind` τα παράγει ο server. */
  floorId?: string;
  area?: number;
  description?: string;
  notes?: string;
  projectId?: string;
  building?: string;
}

interface StorageCreateResponse {
  storageId: string;
}

export const POST = withStandardRateLimit(
  withAuth<ApiSuccessResponse<StorageCreateResponse>>(
    async (request: NextRequest, ctx: AuthContext, _cache: PermissionCache) => {
      try {
        const parsed = safeParseBody(CreateStorageSchema, await request.json());
        if (parsed.error) throw new ApiError(400, 'Validation failed');
        const body = parsed.data;

        // ADR-898 §21.6 Ε6-γ/δ — η άγκυρα από τον ΕΝΑ επιλυτή (κοινό με τα `parking`): το έργο προκύπτει από το
        // κτίριο· χωρίς κτίριο περνά από τον φύλακα έργου. Ως τις 2026-10-05 εδώ το `projectId` γραφόταν **ωμό**.
        const { buildingId, projectId } = await resolveNewSpaceAnchor({ ctx, path: STORAGES_PATH }, body);
        // ADR-903 §6 — ο όροφος από το έγγραφό του (ίδιο κτίριο, ίδια εταιρεία)· μία πηγή.
        const hosted = await resolveHostedFloorForCreate(getAdminFirestore(), ctx, body.floorId, buildingId);

        // Entity-specific fields (exclude common fields handled by createEntity)
        // Τα κοινά με τα `parking` (και η κατάσταση στη γέννηση, ADR-777 §8.60.20)
        // έρχονται από τον SSoT· ο έλεγχος εγκυρότητας `type` μένει **εδώ**
        // επίτηδες (τα parking δεν τον κάνουν — βλ. σχόλιο στον SSoT).
        const entitySpecificFields: Record<string, unknown> = {
          name: body.name.trim(),
          buildingId,
          type: isValidStorageType(body.type || 'small') ? body.type || 'small' : 'small',
          ...mapCommonSpaceCreateFields(body),
          ...hosted,
        };

        // Το `projectId` είναι **ήδη επιλυμένο** από την άγκυρα παραπάνω — ποτέ ωμό από το σώμα.
        if (projectId) entitySpecificFields.projectId = projectId;
        // Ιδιαίτερο των storages.
        if (body.building?.trim()) entitySpecificFields.building = body.building.trim();

        logger.info('Creating storage unit', { name: body.name, buildingId, companyId: ctx.companyId });

        // 🏢 ADR-238: Centralized entity creation
        // ADR-233 — ο κωδικός από τον αριθμό του ορόφου-φιλοξενούντα (ήταν `parseInt` ελεύθερου κειμένου ⇒ «Ισόγειο»→0).
        const result = await createEntity('storage', {
          auth: ctx,
          parentId: buildingId,
          entitySpecificFields,
          codeOptions: {
            currentValue: body.code?.trim() || body.name.trim(),
            floorLevel: hosted.floor ?? 0,
          },
          apiPath: '/api/storages (POST)',
        });

        // ADR-029 Phase D: search_documents written by Cloud Function onStorageWrite.
        return apiSuccess<StorageCreateResponse>(
          { storageId: result.id },
          'Storage unit created successfully'
        );
      } catch (error) {
        const refusal = asApiError(error);
        if (refusal) throw refusal;
        logger.error('Error creating storage', { error: getErrorMessage(error) });
        throw new ApiError(500, getErrorMessage(error, 'Failed to create storage unit'));
      }
    },
    { permissions: 'units:units:create' }
  )
);
