/**
 * =============================================================================
 * STORAGE: DXF THUMBNAIL GENERATION (onFinalize)
 * =============================================================================
 *
 * When the browser-side DXF processing pipeline (ADR-033) uploads the
 * processed scene JSON alongside the original `.dxf`, this trigger rasterizes
 * the record's scene into a PNG thumbnail and writes it back to Storage + the
 * Firestore `files` record (`thumbnailUrl`). The thumbnail becomes the SSoT
 * preview consumed by the property showcase surface (ADR-312 Phase 3) — PDF
 * embed, public showcase page, file lists, level cards.
 *
 * WHY we trigger on `.dxf.processed.json` (not the raw `.dxf`):
 *   - The browser is the SSoT DXF parser (ADR-033). When the processed JSON
 *     lands in Storage, the scene is *known* to be renderable.
 *   - A trigger on the raw `.dxf` would fire before processedData exists,
 *     forcing us to implement a second DXF parser inside Cloud Functions.
 *
 * ⚠️ This is the **import** trigger only. Every later scene save is followed by the
 * `dxfThumbnailRefresh` queue (ADR-922 §3.12, `dxf-thumbnail-refresh.ts`). Both run the
 * ONE body, `renderDxfThumbnail` (`dxf-thumbnail-render.ts`).
 *
 * IDEMPOTENCY:
 *   - Exits early if the record's thumbnail is **current** (`isThumbnailCurrentNow`: recipe
 *     AND content revision AND plan view, ADR-922 §3.10 · §3.12 · §3.15).
 *   - The thumbnail path is deterministic, so a retried upload overwrites; the stamp is CAS.
 *
 * @module functions/storage/dxf-thumbnail-onfinalize
 * @enterprise ADR-033 (Floorplan Processing), ADR-312 Phase 3 (Property Showcase), ADR-922 §3.12
 */

import * as functions from 'firebase-functions/v1';
import * as admin from 'firebase-admin';

import { COLLECTIONS } from '../config/firestore-collections';
import { isThumbnailCurrentNow } from '../generated/services/dxf-raster/dxf-thumbnail-render-core';
import { readPlanViewSourcesOfFile } from '../generated/services/dxf-raster/plan-view-sources';
import { FILE_COMPANION_KINDS } from '../generated/lib/files/file-companion-objects';
import { fileStorageBucketNames } from './file-record-bucket';
import { finalizedObjectOf, type FinalizedObject } from './finalized-object';
import { FINALIZE_RUNTIME, gen1Memory } from './finalize-runtime';
import { renderDxfThumbnail } from './dxf-thumbnail-render';

/** Η επεξεργασμένη σκηνή ενός `.dxf` — η κατάληξη από το μητρώο συνοδευτικών, όχι ξαναγραμμένη εδώ (ADR-899 §9 θέμα 6). */
const PROCESSED_SUFFIX = `.dxf${FILE_COMPANION_KINDS.dxfProcessedScene.suffix}`;

/**
 * **Το σώμα** — ίδιο για κάθε κάδο και κάθε γενιά (ADR-895 Α7 · Φ2). Το καλούν το gen1 binding του
 * κανονικού κάδου (εδώ) και τα gen2 bindings των περιφερειακών (`regional-storage-triggers.ts`), που
 * τρέχουν στην περιοχή του κάδου τους ⇒ τα bytes ΕΕ ραστεροποιούνται στην ΕΕ και η μικρογραφία
 * γράφεται δίπλα στο πρωτότυπο, στον ΙΔΙΟ κάδο.
 */
export async function generateDxfThumbnailOnFinalize(object: FinalizedObject): Promise<void> {
  const filePath = object.name;
  if (!filePath) return;
  if (!filePath.startsWith('companies/')) return;
  if (!filePath.endsWith(PROCESSED_SUFFIX)) return;

  const dxfStoragePath = filePath.slice(0, -FILE_COMPANION_KINDS.dxfProcessedScene.suffix.length);
  const segments = dxfStoragePath.split('/');
  const fileId = segments[segments.length - 1].split('.')[0];
  if (!fileId) return;

  const snap = await admin.firestore().collection(COLLECTIONS.FILES).doc(fileId).get();
  if (!snap.exists) {
    functions.logger.warn('DXF thumbnail skipped — no file record', { fileId, filePath });
    return;
  }
  const record = snap.data() as Record<string, unknown>;
  if (await isThumbnailCurrentNow(record, () => readPlanViewSourcesOfFile(admin.firestore(), fileId, record))) {
    functions.logger.info('DXF thumbnail skipped — current thumbnail already present', { fileId });
    return;
  }

  try {
    const outcome = await renderDxfThumbnail({ fileId, record, originalBucketName: object.bucket });
    if (outcome.status !== 'rendered') functions.logger.info('DXF thumbnail not stamped', { fileId, status: outcome.status });
  } catch (err) {
    functions.logger.error('DXF thumbnail generation failed', {
      fileId,
      dxfStoragePath,
      bucket: object.bucket,
      error: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    });
  }
}

/** gen1 — ο κανονικός κάδος, όπως πάντα (όνομα/γενιά αμετάβλητα: αλλαγή = delete+create στο deploy). */
export const onDxfProcessedFinalize = functions
  .runWith({
    timeoutSeconds: FINALIZE_RUNTIME.dxfThumbnail.timeoutSeconds,
    memory: gen1Memory(FINALIZE_RUNTIME.dxfThumbnail),
  })
  .storage.object()
  .onFinalize(async (raw) => {
    const object = finalizedObjectOf(raw, fileStorageBucketNames());
    if (object) await generateDxfThumbnailOnFinalize(object);
  });
