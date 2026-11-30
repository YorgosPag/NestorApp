/**
 * =============================================================================
 * SSoT — DXF thumbnail self-heal (ADR-312 Phase 7.3)
 * =============================================================================
 *
 * Single-source helper for producing the two artifacts that make a DXF
 * previewable inside the showcase surface:
 *
 *   1. `.dxf.processed.json` — browser-parsed scene serialised on Storage.
 *      Normally produced by `POST /api/floorplans/process` after a client
 *      upload; absent for legacy DXFs that never hit that endpoint.
 *
 *   2. `.dxf.thumbnail.png` — raster preview derived from the processed
 *      scene. Normally produced by the Cloud Function trigger
 *      `onDxfProcessedFinalize` once `.processed.json` lands.
 *
 * This module exposes a self-contained `ensureDxfThumbnail(fileId)` that
 * inspects the current Firestore state and invokes exactly the step that's
 * still missing — never duplicates work, never re-rasterises a DXF whose
 * thumbnail is **current** (`isThumbnailCurrent`, ADR-922 §3.10: an older recipe
 * IS missing work and is re-rendered). Used by:
 *
 *   - `api/showcase/[token]/route.ts` — fire-and-forget self-heal when a
 *     linked parking/storage DXF is discovered without `thumbnailUrl`.
 *   - `api/admin/migrate-dxf-thumbnails/helpers.ts` — batch back-fill.
 *
 * ADR-922 §3.12 — the rendering ORDER and JUDGEMENTS (which scene the record points at today, which bucket,
 * re-check of the scene revision before upload, CAS stamp) live in the ONE portable core
 * `renderDxfThumbnailWith` (`services/dxf-raster/dxf-thumbnail-render-core.ts`), the same one the Cloud
 * Functions run. This file supplies only the Next.js I/O ports — zero duplicated logic.
 *
 * @module services/floorplans/dxf-thumbnail-selfheal
 * @enterprise ADR-312 Phase 7.3
 */
import 'server-only';

import type { Bucket } from '@google-cloud/storage';
import { FieldValue, getAdminFirestore } from '@/lib/firebaseAdmin';
import { fileRecordBucket, fileStorageBucket } from '@/server/files/file-record-bucket';
import { FILE_STORAGE_PLACEMENT_LEGACY } from '@/lib/files/file-storage-placement';
import { COLLECTIONS } from '@/config/firestore-collections';
import { rasterizeDxfScene } from '@/services/dxf-raster/dxf-raster-generator';
import { nextCadFontBytesOf } from '@/services/dxf-raster/cad-fonts/next-cad-font-files';
import {
  mayStampThumbnail,
  sceneRevisionOf,
  type ThumbnailObjectRef,
} from '@/services/dxf-raster/dxf-thumbnail-recipe';
import {
  firebaseDownloadUrl,
  isThumbnailCurrentNow,
  renderDxfThumbnailWith,
  thumbnailStampFields,
  type DxfThumbnailRenderOutcome,
  type DxfThumbnailRenderPorts,
} from '@/services/dxf-raster/dxf-thumbnail-render-core';
import { readPlanViewSourcesOfFile } from '@/services/dxf-raster/plan-view-sources';
import { generateOpaqueToken } from '@/services/enterprise-id.service';
import { createModuleLogger } from '@/lib/telemetry/Logger';
import {
  downloadFile,
  processDxf,
} from '@/app/api/floorplans/process/floorplan-process.service';
import type { FileRecordData } from '@/app/api/floorplans/process/floorplan-process.types';

const logger = createModuleLogger('DxfThumbnailSelfheal');

export type EnsureThumbnailStatus =
  | 'already-present'
  | 'queued-processing'
  | 'rasterized'
  | 'skipped';

/**
 * Self-heal orchestrator — reads the FileRecord state and advances the DXF to
 * the next pipeline stage it's missing. Safe to call fire-and-forget from any
 * request-path server code; always exits quickly for the happy path (thumbnail
 * already present).
 */
export async function ensureDxfThumbnail(fileId: string): Promise<EnsureThumbnailStatus> {
  const adminDb = getAdminFirestore();
  if (!adminDb) return 'skipped';

  const doc = await adminDb.collection(COLLECTIONS.FILES).doc(fileId).get();
  if (!doc.exists) return 'skipped';
  const data = doc.data() as Record<string, unknown>;

  const ext = (data.ext as string | undefined)?.toLowerCase();
  if (ext !== 'dxf') return 'skipped';

  // ADR-922 §3.10 · §3.12 · §3.15 — «υπάρχει» δεν αρκεί: μικρογραφία παλιότερης συνταγής, παλιότερης έκδοσης σκηνής
  // Ή άλλης όψης (ρυθμίσεις επιπέδου · πένες) ξαναποδίδεται εδώ (τεμπέλικα, στην ανάγνωση — το δίχτυ πίσω από την ουρά).
  if (await isThumbnailCurrentNow(data, () => readPlanViewSourcesOfFile(adminDb, fileId, data))) {
    return 'already-present';
  }

  const storagePath = data.storagePath as string | undefined;
  const processedPath = (data.processedData as { processedDataPath?: string } | undefined)
    ?.processedDataPath;

  if (!processedPath) {
    if (!storagePath) return 'skipped';
    // Generate the `.processed.json` artifact — the Cloud Function trigger
    // `onDxfProcessedFinalize` will rasterize the PNG once it lands on
    // Storage. Zero duplicate rasterization path.
    await ensureProcessedDataForDxf({ fileId, storagePath, data });
    logger.info('DXF self-heal queued processing', { fileId });
    return 'queued-processing';
  }

  // Η σκηνή υπάρχει αλλά η μικρογραφία λείπει ή είναι μπαγιάτικη — απόδοση εδώ, με τον ΙΔΙΟ πυρήνα με τα Functions.
  const outcome = await rasterizeDxfThumbnail({ fileId, record: data });
  logger.info('DXF self-heal', { fileId, status: outcome.status });
  return outcome.status === 'rendered' ? 'rasterized' : 'skipped';
}

/**
 * Generate `.dxf.processed.json` + persist `processedData` on the FileRecord.
 * Delegates to the SSoT `processDxf()` server service so the output is
 * byte-for-byte identical to what `/api/floorplans/process` produces.
 * Returns the resulting `processedDataPath`.
 */
export async function ensureProcessedDataForDxf(args: {
  fileId: string;
  storagePath: string;
  data: Record<string, unknown>;
}): Promise<string> {
  // ADR-895 Α2 — ο κάδος αποφασίζεται από την εγγραφή (`storagePlacement`), ποτέ σιωπηλά.
  const bucket = fileRecordBucket(args.data);
  const adminDb = getAdminFirestore();
  if (!adminDb) throw new Error('Admin Firestore unavailable');

  const ext = ((args.data.ext as string | undefined) ?? 'dxf').toLowerCase();
  if (ext !== 'dxf') {
    throw new Error(`not a DXF (ext=${ext})`);
  }

  const rawBuffer = await downloadFile(bucket, args.storagePath);

  const fileData: FileRecordData = {
    id: args.fileId,
    storagePath: args.storagePath,
    contentType: (args.data.contentType as string | undefined) ?? 'application/octet-stream',
    ext: 'dxf',
    originalFilename: (args.data.originalFilename as string | undefined) ?? '',
    displayName: (args.data.displayName as string | undefined) ?? '',
    companyId: args.data.companyId as string | undefined,
  };

  const result = await processDxf(rawBuffer, fileData, bucket);
  const processedDataPath = result.processedData.processedDataPath;
  if (!processedDataPath) {
    throw new Error('processDxf returned no processedDataPath');
  }

  await adminDb.collection(COLLECTIONS.FILES).doc(args.fileId).update({
    processedData: result.processedData,
    updatedAt: new Date(),
  });

  return processedDataPath;
}

/** Ο κάδος ενός αντικειμένου από το είδος του: δίπλα στο πρωτότυπο ⇒ κάδος της εγγραφής (ADR-895 Α2)· αλλιώς ο κανονικός. */
function bucketOf(ref: ThumbnailObjectRef, record: Record<string, unknown>): Bucket {
  return ref.home === 'client-default' ? fileStorageBucket(FILE_STORAGE_PLACEMENT_LEGACY) : fileRecordBucket(record);
}

/** Οι θύρες I/O του Next για τον ΕΝΑΝ πυρήνα (`renderDxfThumbnailWith`) — ίδιος με των Cloud Functions. */
function selfHealPorts(fileId: string, record: Record<string, unknown>): DxfThumbnailRenderPorts {
  const adminDb = getAdminFirestore();
  if (!adminDb) throw new Error('Admin Firestore unavailable');
  const ref = adminDb.collection(COLLECTIONS.FILES).doc(fileId);
  return {
    download: async (source) => (await bucketOf(source, record).file(source.path).download())[0],
    rasterize: (scene) => rasterizeDxfScene(scene),
    fontBytesOf: nextCadFontBytesOf,
    viewSources: () => readPlanViewSourcesOfFile(adminDb, fileId, record),
    currentRevision: async () => {
      const snap = await ref.get();
      return snap.exists ? sceneRevisionOf(snap.data() as Record<string, unknown>) : undefined;
    },
    upload: async (target, png) => {
      const bucket = bucketOf(target, record);
      const token = generateOpaqueToken();
      await bucket.file(target.path).save(png, {
        contentType: 'image/png',
        resumable: false,
        metadata: {
          cacheControl: 'public, max-age=3600',
          metadata: { firebaseStorageDownloadTokens: token, derivedFrom: fileId, source: 'dxf-thumbnail-selfheal' },
        },
      });
      return firebaseDownloadUrl(bucket.name, target.path, token);
    },
    stamp: (stamp) =>
      adminDb.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists || !mayStampThumbnail(snap.data() as Record<string, unknown>, stamp.thumbnailSourceRevision)) return false;
        tx.update(ref, { ...thumbnailStampFields(stamp), thumbnailUpdatedAt: FieldValue.serverTimestamp() });
        return true;
      }),
  };
}

/**
 * Απόδοση της μικρογραφίας της σκηνής που δείχνει **σήμερα** η εγγραφή — ο ΙΔΙΟΣ πυρήνας με τα Cloud Functions
 * (ADR-922 §3.12): σωστή σκηνή, σωστός κάδος, σφραγίδα έκδοσης με CAS.
 */
export async function rasterizeDxfThumbnail(args: {
  fileId: string;
  record: Record<string, unknown>;
}): Promise<DxfThumbnailRenderOutcome> {
  const outcome = await renderDxfThumbnailWith(args.fileId, args.record, selfHealPorts(args.fileId, args.record));
  if (outcome.status === 'rendered' && outcome.excludedOutliers > 0) {
    logger.info('DXF thumbnail framed without isolated ink', {
      fileId: args.fileId,
      excludedOutliers: outcome.excludedOutliers,
    });
  }
  return outcome;
}
