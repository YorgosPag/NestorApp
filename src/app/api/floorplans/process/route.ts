/**
 * =============================================================================
 * Floorplan Processing API Route
 * =============================================================================
 *
 * Server-side DXF/PDF processing that bypasses CORS restrictions.
 * Uses Firebase Admin SDK for direct Storage access.
 *
 * @module api/floorplans/process
 * @enterprise ADR-033 - Floorplan Processing Pipeline
 */

import { NextRequest, NextResponse } from 'next/server';
import { withAuth, logAuditEvent } from '@/lib/auth';
import type { AuthContext, PermissionCache } from '@/lib/auth';
import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { fileRecordBucket } from '@/server/files/file-record-bucket';
import { withHeavyRateLimit } from '@/lib/middleware/with-rate-limit';
import { createModuleLogger } from '@/lib/telemetry';
import { COLLECTIONS } from '@/config/firestore-collections';
import { getErrorMessage } from '@/lib/error-utils';
import type {
  ProcessFloorplanRequest,
  ProcessFloorplanResponse,
  ProcessFloorplanInProgressResponse,
  FileRecordData,
  FirebaseAdminError,
} from './floorplan-process.types';
import {
  getFileType,
  downloadFile,
  processDxf,
  processPdf,
  NotDxfPayloadError,
} from './floorplan-process.service';
import { NOT_DXF_PAYLOAD_ERROR_CODE } from '@/services/floorplans/floorplan-processability';
import { fileResource } from '../../files/_shared/file-ownership';
import { nowISO } from '@/lib/date-local';
import { safeFireAndForget } from '@/lib/safe-fire-and-forget';

const logger = createModuleLogger('FloorplanProcessRoute');

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Το **ένα** «δεν βρέθηκε» αυτής της διαδρομής — ADR-742 §7.1.
 *
 * Το καλούν **και οι δύο** κλάδοι: το αρχείο όντως λείπει, ή ανήκει αλλού και ο
 * καλών δεν δικαιούται να το μάθει. Το `errorCode` κρατιέται γιατί ο **γνήσιος**
 * κλάδος το έγραφε: μεταμφίεση που το παρέλειπε θα ξεχώριζε **στο σώμα**, δηλαδή
 * θα μαρτυρούσε ακριβώς αυτό που υποτίθεται ότι κρύβει.
 */
const fileNotFoundResponse = (): NextResponse<ProcessFloorplanResponse> =>
  NextResponse.json(
    { success: false, error: fileResource.notFoundMessage, errorCode: 'FILE_NOT_FOUND' },
    { status: 404 },
  );

/**
 * POST /api/floorplans/process
 * @rateLimit HEAVY (10 req/min)
 */
export const POST = withHeavyRateLimit(
  async (request: NextRequest) => {
    const handler = withAuth<ProcessFloorplanResponse>(
      async (req: NextRequest, ctx: AuthContext, _cache: PermissionCache) => {
        return handleProcessFloorplan(req, ctx);
      },
      { permissions: 'floorplans:floorplans:process' }
    );
    return handler(request);
  }
);

async function handleProcessFloorplan(
  request: NextRequest,
  ctx: AuthContext
): Promise<NextResponse<ProcessFloorplanResponse>> {
  const startTime = Date.now();
  let lockedFileId: string | null = null;

  logger.info('Request', { email: ctx.email, companyId: ctx.companyId });

  try {
    // 1. PARSE & VALIDATE
    const body = (await request.json()) as ProcessFloorplanRequest;
    const { fileId, forceReprocess = false } = body;

    if (!fileId || typeof fileId !== 'string') {
      return NextResponse.json(
        { success: false, error: 'fileId is required', errorCode: 'INVALID_REQUEST' },
        { status: 400 }
      );
    }

    // 2. FIREBASE ADMIN
    const adminDb = getAdminFirestore();

    // 3.+4. FETCH FILE RECORD **ΚΑΙ** TENANT ISOLATION — μία πράξη (ADR-742 §7.1)
    //
    // 🔄 Ήταν δύο βήματα με **δύο** ελαττώματα: το ξένο αρχείο απαντούσε
    // `403 'Access denied'` ενώ το ανύπαρκτο `404` (μαντείο ύπαρξης, §3.3), και
    // το `fileData.companyId &&` παρέκαμπτε **επίτηδες** τον έλεγχο για αρχεία
    // χωρίς tenant — δηλαδή τα έδινε σε **οποιονδήποτε** (§4).
    const owned = await fileResource.load({
      docId: fileId,
      caller: ctx,
      action: 'process',
      refusal: fileNotFoundResponse,
      db: adminDb,
    });
    if (owned.refusal) {
      return owned.refusal;
    }

    const fileData = { id: owned.doc.id, ...owned.doc.data } as FileRecordData;

    // ADR-895 Α2 — ο κάδος αποφασίζεται από την εγγραφή (`storagePlacement`), ποτέ από env.
    // Το processed JSON γράφεται στον ΙΔΙΟ κάδο μέσα στο `processDxf` (δίπλα στο πρωτότυπο).
    const bucket = fileRecordBucket(fileData);

    // 5. CHECK ALREADY PROCESSED (fast path — no lock needed)
    if (fileData.processedData && !forceReprocess) {
      return NextResponse.json({
        success: true,
        fileId,
        fileType: fileData.processedData.fileType,
        processedAt: new Date(fileData.processedData.processedAt).toISOString(),
        stats: fileData.processedData.scene
          ? {
              entityCount: fileData.processedData.scene.entities.length,
              layerCount: Object.keys(fileData.processedData.scene.layers).length,
              parseTimeMs: 0,
            }
          : undefined,
      });
    }

    // 6. DETERMINE FILE TYPE — **ΠΡΙΝ** το κλείδωμα (ADR-866 §2.10.9): η άρνηση μετά το
    // `processingStatus: 'processing'` επέστρεφε 400 **χωρίς** να το ελευθερώσει ⇒ αρχείο
    // κλειδωμένο για πάντα, και κάθε επόμενο αίτημα απαντούσε «in_progress».
    const fileType = getFileType(fileData.ext || '');
    if (!fileType) {
      return NextResponse.json(
        { success: false, error: `Unsupported file type: ${fileData.ext}`, errorCode: 'UNSUPPORTED_TYPE' },
        { status: 400 }
      );
    }

    // 5b. ATOMIC LOCK — cross-instance safe via Firestore transaction
    // Replaces the in-memory Set which was per-lambda and unreliable on Vercel.
    const fileRef = adminDb.collection(COLLECTIONS.FILES).doc(fileId);
    let isAlreadyProcessing = false;

    await adminDb.runTransaction(async (txn) => {
      const snap = await txn.get(fileRef);
      const current = snap.data();
      if (current?.processingStatus === 'processing') {
        isAlreadyProcessing = true;
        return;
      }
      txn.update(fileRef, { processingStatus: 'processing' });
    });

    if (isAlreadyProcessing) {
      logger.info('File already being processed (Firestore lock)', { fileId });
      return NextResponse.json<ProcessFloorplanInProgressResponse>({
        success: true,
        status: 'in_progress',
        fileId,
      });
    }

    lockedFileId = fileId;

    // 7. DOWNLOAD + PROCESS
    const rawBuffer = await downloadFile(bucket, fileData.storagePath);

    const result = fileType === 'dxf'
      ? await processDxf(rawBuffer, fileData, bucket)
      : processPdf(rawBuffer);

    // 8. SAVE METADATA TO FIRESTORE + release lock
    await adminDb.collection(COLLECTIONS.FILES).doc(fileId).update({
      processedData: result.processedData,
      processingStatus: 'done',
      updatedAt: nowISO(),
    });

    // 9. AUDIT LOG
    const duration = Date.now() - startTime;
    // ADR-438 #3: ΜΕΤΑΒΑΛΛΕΙ κατάσταση (γράφει processedData + processingStatus:'done'
    // παραπάνω) ⇒ `data_updated`, ΟΧΙ `data_accessed`. Ως access tier κληρονομούσε
    // 1μηνο retention + lossy fire-and-forget delivery για ένα business γεγονός.
    // Ως compliance: 12 μήνες, blocking, ποτέ dedup.
    await logAuditEvent(ctx, 'data_updated', fileId, 'api', {
      metadata: {
        path: '/api/floorplans/process',
        reason: `Floorplan processed: ${fileData.displayName} (${result.processedData.fileType}, ${duration}ms)`,
      },
    });

    return NextResponse.json({
      success: true,
      fileId,
      fileType: result.processedData.fileType,
      processedAt: new Date(result.processedData.processedAt).toISOString(),
      stats: result.stats,
      // ADR-635 Φ3 — surface partial-import warnings to the client (Revit-style report).
      ...(result.warnings && result.warnings.length > 0 && { warnings: result.warnings }),
    });
  } catch (error) {
    if (lockedFileId) {
      const adminDb = getAdminFirestore();
      safeFireAndForget(
        adminDb.collection(COLLECTIONS.FILES).doc(lockedFileId).update({ processingStatus: 'error' }),
        'FloorplanProcessRoute.releaseLock',
        { fileId: lockedFileId }
      );
    }

    // ADR-922 §3.10 — ιδιότητα του αρχείου, όχι βλάβη: 422 με ονομασμένο κωδικό ⇒ ο πελάτης δεν ξαναδοκιμάζει.
    if (error instanceof NotDxfPayloadError) {
      logger.warn('Payload is not a DXF drawing', { fileId: lockedFileId, payloadKind: error.payloadKind });
      return NextResponse.json(
        {
          success: false,
          error: 'Payload is not a DXF drawing',
          errorCode: NOT_DXF_PAYLOAD_ERROR_CODE,
          details: error.payloadKind,
        },
        { status: 422 }
      );
    }

    const firebaseError = error as FirebaseAdminError | null;
    const errorMessage = getErrorMessage(error);

    logger.error('Error', {
      message: errorMessage,
      code: firebaseError?.code,
      stack: error instanceof Error ? error.stack?.substring(0, 500) : undefined,
    });

    return NextResponse.json(
      {
        success: false,
        error: 'Floorplan processing failed',
        errorCode: firebaseError?.code || 'PROCESSING_ERROR',
        details: errorMessage,
      },
      { status: 500 }
    );
  }
}
