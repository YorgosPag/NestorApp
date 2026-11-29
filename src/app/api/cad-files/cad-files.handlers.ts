/**
 * 📐 CAD FILES API — ENTERPRISE HANDLERS (ADR-288)
 *
 * Centralizes cadFiles metadata writes through a server-side upsert pipeline.
 * Replaces direct client-side setDoc() calls in `dxf-firestore-storage.impl.ts`
 * (browser-side writes) with authenticated, audited, tenant-isolated endpoints.
 *
 * @see ADR-288 — CAD File Metadata Centralization
 * @see ADR-031 — File Storage Consolidation (cadFiles → files dual-write)
 * @see ADR-285 — DXF Levels + cadFiles Tenant Scoping
 * @see ADR-238 — Entity Creation Centralization (pattern reference)
 *
 * 🔒 SECURITY:
 * - Permission: dxf:files:view (read) · dxf:files:upload (write)
 * - ⛔ ΚΑΜΙΑ διαγραφή εδώ (ADR-845 §7.17 Α6): το σχέδιο πάει στον κάδο από τη ΜΙΑ πόρτα
 *   (`POST /api/files/trash`), που κρίνει, καταγράφει και ξαναπροβάλλει την αγγελία.
 * - Admin SDK for server-side writes
 * - Tenant isolation: enforced on every read/write by companyId check
 */

import { NextRequest, NextResponse } from 'next/server';
import type { AuthContext } from '@/lib/auth';
import { COLLECTIONS } from '@/config/firestore-collections';
import { ApiError, apiSuccess, type ApiSuccessResponse } from '@/lib/api/ApiErrorHandler';
import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { createModuleLogger } from '@/lib/telemetry';
import { logAuditEvent } from '@/lib/auth/audit';
import { isRoleBypass } from '@/lib/auth/roles';
import { getErrorMessage } from '@/lib/error-utils';
import { safeParseBody } from '@/lib/validation/shared-schemas';
import { UpsertCadFileSchema, type UpsertCadFileInput } from './cad-files.schemas';
import { writeToFilesCollection } from './dual-write-to-files';
import type {
  CadFileDocument,
  CadFileGetResponse,
  CadFileUpsertResponse,
} from './cad-files.types';

const logger = createModuleLogger('CadFilesRoute');

type CadFileRevisionOutcome =
  | { readonly denied: true }
  | { readonly denied: false; readonly created: boolean; readonly newVersion: number };

/**
 * 🔒 ADR-922 §3.12 — ανάγνωση `revision` + γραφή στο ΙΔΙΟ transaction. Το `revision` είναι σφραγίδα περιεχομένου
 * (μικρογραφία · δημοσιευμένο μοντέλο, ακριβής ισότητα): χωρίς transaction δύο ταυτόχρονες αποθηκεύσεις έπαιρναν τον
 * ΙΔΙΟ αριθμό για ΔΙΑΦΟΡΕΤΙΚΟ περιεχόμενο. Η απόρριψη ενοικιαστή αποφασίζεται μέσα, καταγράφεται από τον καλούντα (ένα
 * ίχνος ανά αίτημα, όχι ανά επανάληψη transaction).
 */
async function commitCadFileRevision(body: UpsertCadFileInput, ctx: AuthContext): Promise<CadFileRevisionOutcome> {
  const adminDb = getAdminFirestore();
  const fileDocRef = adminDb.collection(COLLECTIONS.FILES).doc(body.fileId);
  return adminDb.runTransaction(async (tx): Promise<CadFileRevisionOutcome> => {
    const fileSnapshot = await tx.get(fileDocRef);
    const existing = fileSnapshot.exists ? (fileSnapshot.data() as Record<string, unknown> | undefined) : undefined;
    const existingCompanyId = existing?.companyId as string | null | undefined;

    // Tenant isolation: bypass only for super_admin
    if (existingCompanyId && existingCompanyId !== ctx.companyId && !isRoleBypass(ctx.globalRole)) {
      return { denied: true };
    }

    const created = !fileSnapshot.exists;
    const newVersion = created ? 1 : ((existing?.revision as number | undefined) ?? 0) + 1;

    // 🏢 ADR-292 Phase 3: Write to `files` collection (primary — was dual-write)
    await writeToFilesCollection({
      fileId: body.fileId,
      fileName: body.fileName,
      downloadUrl: body.storageUrl,
      sizeBytes: body.sizeBytes,
      entityCount: body.entityCount,
      layerCount: body.layerCount,
      version: newVersion,
      companyId: ctx.companyId,
      createdBy: ctx.uid,
      context: body.context,
      // 🛡️ ADR-420 — write entity identity (entityType/entityId/projectId) ONLY on
      // create so a later auto-save's stale context.floorId can't drift `entityId`.
      isCreate: created,
      transaction: tx,
    });
    return { denied: false, created, newVersion };
  });
}

/**
 * POST /api/cad-files — Upsert DXF file metadata.
 *
 * 🏢 ADR-292 Phase 3: Writes ONLY to `files` collection (was cadFiles + dual-write).
 * The `cadFiles` collection is deprecated — all reads/writes go through `files`.
 * API route name preserved for backward compatibility with client mutation gateway.
 */
export async function handleUpsertCadFile(
  request: NextRequest,
  ctx: AuthContext
): Promise<NextResponse<ApiSuccessResponse<CadFileUpsertResponse>>> {
  try {
    const parsed = safeParseBody(UpsertCadFileSchema, await request.json());
    if (parsed.error) {
      throw new ApiError(400, 'Validation failed');
    }
    const body = parsed.data;

    const outcome = await commitCadFileRevision(body, ctx);

    if (outcome.denied) {
      await logAuditEvent(ctx, 'access_denied', body.fileId, 'api', {
        metadata: {
          path: '/api/cad-files (POST upsert)',
          reason: 'Tenant isolation violation — files companyId mismatch',
        },
      });
      throw new ApiError(403, 'Access denied — tenant isolation violation');
    }
    const { created, newVersion } = outcome;

    // Audit trail (best-effort)
    await logAuditEvent(ctx, 'data_created', body.fileId, 'api', {
      newValue: {
        type: 'status',
        value: {
          fileId: body.fileId,
          version: newVersion,
          created,
          entityCount: body.entityCount,
        },
      },
      metadata: {
        path: '/api/cad-files (POST upsert)',
        reason: created
          ? 'DXF FileRecord created (ADR-292 Phase 3)'
          : 'DXF FileRecord updated (ADR-292 Phase 3)',
      },
    });

    logger.info('[CadFiles/Upsert] FileRecord written', {
      fileId: body.fileId,
      version: newVersion,
      created,
      companyId: ctx.companyId,
    });

    return apiSuccess<CadFileUpsertResponse>(
      {
        fileId: body.fileId,
        version: newVersion,
        created,
      },
      created ? 'CAD file metadata created' : `CAD file metadata updated (v${newVersion})`
    );
  } catch (error) {
    if (error instanceof ApiError) throw error;
    logger.error('[CadFiles/Upsert] Error', {
      error: getErrorMessage(error),
      userId: ctx.uid,
    });
    throw new ApiError(500, getErrorMessage(error, 'Failed to upsert CAD file metadata'));
  }
}

/**
 * GET /api/cad-files?fileId=... — Fetch cadFile metadata by id.
 */
export async function handleGetCadFile(
  request: NextRequest,
  ctx: AuthContext
): Promise<NextResponse<CadFileGetResponse>> {
  try {
    const { searchParams } = new URL(request.url);
    const fileId = searchParams.get('fileId');

    if (!fileId) {
      return NextResponse.json(
        { success: false, error: 'fileId query parameter is required' },
        { status: 400 }
      );
    }

    // 🏢 ADR-292 Phase 3: Read from `files` collection (was cadFiles)
    const adminDb = getAdminFirestore();
    const snapshot = await adminDb.collection(COLLECTIONS.FILES).doc(fileId).get();

    if (!snapshot.exists) {
      return NextResponse.json(
        { success: false, error: 'CAD file metadata not found' },
        { status: 404 }
      );
    }

    const data = snapshot.data() as Record<string, unknown>;
    const docCompanyId = data.companyId as string | null | undefined;

    if (
      docCompanyId &&
      docCompanyId !== ctx.companyId &&
      !isRoleBypass(ctx.globalRole)
    ) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 403 });
    }

    return NextResponse.json({
      success: true,
      metadata: { id: snapshot.id, ...data } as CadFileDocument,
      message: 'CAD file metadata found',
    });
  } catch (error) {
    logger.error('[CadFiles/Get] Error', {
      error: getErrorMessage(error),
      userId: ctx.uid,
    });
    return NextResponse.json(
      {
        success: false,
        error: 'Failed to fetch CAD file metadata',
        details: getErrorMessage(error),
      },
      { status: 500 }
    );
  }
}
