/**
 * Server-only helpers for the DXF thumbnail back-fill (ADR-312 Phase 3).
 *
 * The heavy-lifting (processed-JSON generation, rasterization, Firestore
 * write-back) lives in the SSoT module
 * `src/services/floorplans/dxf-thumbnail-selfheal.ts` — same module used by
 * the public showcase route for fire-and-forget self-heal (Phase 7.3). This
 * file is pure orchestration: candidate discovery + iteration + reporting.
 */
import 'server-only';

import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { COLLECTIONS } from '@/config/firestore-collections';
import { createModuleLogger } from '@/lib/telemetry/Logger';
import {
  ensureProcessedDataForDxf,
  rasterizeDxfThumbnail,
} from '@/services/floorplans/dxf-thumbnail-selfheal';
import { isThumbnailCurrentNow } from '@/services/dxf-raster/dxf-thumbnail-render-core';
import { readPlanViewSourcesOfFile } from '@/services/dxf-raster/plan-view-sources';
import { NotDxfPayloadError } from '@/app/api/floorplans/process/floorplan-process.service';

const logger = createModuleLogger('MigrateDxfThumbnails');

export interface MigrationOptions {
  companyId: string;
  limit: number;
  dryRun: boolean;
}

export interface MigrationResultItem {
  fileId: string;
  status: 'rasterized' | 'skipped' | 'failed';
  reason?: string;
  thumbnailUrl?: string;
  pngBytes?: number;
  rendered?: number;
  skipped?: number;
}

export interface MigrationReport {
  processed: number;
  rasterized: number;
  skippedCount: number;
  failed: number;
  dryRun: boolean;
  items: MigrationResultItem[];
}

export async function runDxfThumbnailMigration(
  opts: MigrationOptions
): Promise<MigrationReport> {
  const adminDb = getAdminFirestore();
  if (!adminDb) {
    throw new Error('Admin Firestore unavailable');
  }

  const snap = await adminDb
    .collection(COLLECTIONS.FILES)
    .where('companyId', '==', opts.companyId)
    .where('ext', '==', 'dxf')
    .limit(opts.limit * 3)
    .get();

  const candidates: Array<{ id: string; data: Record<string, unknown> }> = [];
  for (const d of snap.docs) {
    const data = d.data() as Record<string, unknown>;
    if (data.isDeleted === true) continue;
    // ADR-922 §3.10 · §3.15 — μόνο οι ΤΡΕΧΟΥΣΕΣ παραλείπονται· παλιότερη συνταγή ή άλλη όψη ξαναποδίδεται.
    if (await isThumbnailCurrentNow(data, () => readPlanViewSourcesOfFile(adminDb, d.id, data))) continue;
    candidates.push({ id: d.id, data });
    if (candidates.length >= opts.limit) break;
  }

  const items: MigrationResultItem[] = [];
  let rasterized = 0;
  let skipped = 0;
  let failed = 0;

  for (const c of candidates) {
    let data = c.data;
    const storagePath = data.storagePath as string | undefined;
    const processedPath = (data.processedData as { processedDataPath?: string } | undefined)?.processedDataPath;
    // ADR-922 §3.12 — εγγραφή χωρίς πρωτότυπο (γέννηση από τον viewer) αποδίδεται από τη σκηνή της· μόνο «τίποτα» παραλείπεται.
    if (!processedPath && !storagePath) {
      items.push({ fileId: c.id, status: 'skipped', reason: 'missing storagePath and scene' });
      skipped += 1;
      continue;
    }

    if (!processedPath && storagePath) {
      if (opts.dryRun) {
        items.push({
          fileId: c.id,
          status: 'skipped',
          reason: 'dryRun (would generate processedData)',
        });
        skipped += 1;
        continue;
      }
      try {
        const generatedPath = await ensureProcessedDataForDxf({
          fileId: c.id,
          storagePath,
          data,
        });
        data = { ...data, processedData: { ...(data.processedData as object | undefined), processedDataPath: generatedPath } };
      } catch (err) {
        // ADR-922 §3.10 — bytes που ΔΕΝ είναι DXF (π.χ. JSON σκηνής ως `.dxf`) = ιδιότητα του αρχείου, όχι βλάβη:
        // παραλείπεται με ονομασμένο λόγο και ΔΕΝ γράφεται κενό `processedData`.
        if (err instanceof NotDxfPayloadError) {
          items.push({ fileId: c.id, status: 'skipped', reason: `not a DXF payload (${err.payloadKind})` });
          skipped += 1;
          continue;
        }
        const msg = err instanceof Error ? err.message : String(err);
        logger.warn('DXF processedData auto-generation failed', {
          fileId: c.id,
          error: msg,
        });
        items.push({ fileId: c.id, status: 'failed', reason: `auto-process failed: ${msg}` });
        failed += 1;
        continue;
      }
    }

    if (opts.dryRun) {
      items.push({ fileId: c.id, status: 'skipped', reason: 'dryRun' });
      skipped += 1;
      continue;
    }

    try {
      // ADR-922 §3.12 — ο ΕΝΑΣ πυρήνας: η σκηνή που δείχνει σήμερα η εγγραφή, στον κάδο του είδους της.
      const result = await rasterizeDxfThumbnail({ fileId: c.id, record: data });
      if (result.status !== 'rendered') {
        items.push({ fileId: c.id, status: 'skipped', reason: result.status });
        skipped += 1;
        continue;
      }
      items.push({
        fileId: c.id,
        status: 'rasterized',
        thumbnailUrl: result.thumbnailUrl,
        pngBytes: result.pngBytes,
        rendered: result.rendered,
        skipped: result.skipped,
      });
      rasterized += 1;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn('DXF thumbnail migration failed for file', { fileId: c.id, error: msg });
      items.push({ fileId: c.id, status: 'failed', reason: msg });
      failed += 1;
    }
  }

  return {
    processed: candidates.length,
    rasterized,
    skippedCount: skipped,
    failed,
    dryRun: opts.dryRun,
    items,
  };
}
