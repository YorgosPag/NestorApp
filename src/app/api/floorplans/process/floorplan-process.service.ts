/**
 * DXF/PDF processing logic for floorplan API route.
 * Extracted for Google SRP compliance (route.ts ≤ 300 lines).
 *
 * @module api/floorplans/process/service
 * @enterprise ADR-033 - Floorplan Processing Pipeline
 */

import { gunzipSync, gzipSync } from 'zlib';
import type { Bucket } from '@google-cloud/storage';
import { createModuleLogger } from '@/lib/telemetry';
import type { FloorplanProcessedData, DxfSceneData } from '@/types/file-record';
import { toDxfSceneData } from '@/services/floorplans/dxf-scene-data-projection';
import { floorplanProcessKindOf, type FloorplanProcessKind } from '@/services/floorplans/floorplan-processability';
import type { FileRecordData } from './floorplan-process.types';
import { fileCompanionPath } from '@/lib/files/file-companion-objects';
import {
  classifyScenePayloadHead,
  SCENE_PAYLOAD_HEAD_BYTES,
  type ScenePayloadKind,
} from '@/lib/dxf-scene/scene-payload-kind';

const logger = createModuleLogger('FloorplanProcessService');

/**
 * **Τα bytes δεν είναι DXF** (ADR-922 §3.10 · ADR-899 §9 θέμα 8) — ο parser αρνείται ό,τι δεν είναι DXF, αντί να
 * επιστρέψει «επιτυχία με 0 οντότητες». 🔴 Μετρημένο 2026-11-29 (`file_dfd2582b…`): JSON σκηνής 2 MB αποθηκευμένο ως
 * `.dxf` πέρασε από τον parser ⇒ κενή σκηνή γράφτηκε ως `processedData` ⇒ ο φορτωτής έδειχνε λευκό καμβά.
 */
export class NotDxfPayloadError extends Error {
  constructor(readonly payloadKind: Exclude<ScenePayloadKind, 'dxf'>) {
    super(`payload is not a DXF drawing (${payloadKind})`);
    this.name = 'NotDxfPayloadError';
  }
}

/** Η μορφή κρίνεται από τα **bytes** — ίδιος κριτής και ίδια αποκωδικοποίηση κεφαλής (UTF-8) με τον client. */
export function assertDxfPayload(rawBuffer: Buffer): void {
  const kind = classifyScenePayloadHead(rawBuffer.subarray(0, SCENE_PAYLOAD_HEAD_BYTES).toString('utf8'));
  if (kind !== 'dxf') throw new NotDxfPayloadError(kind);
}

export interface ProcessResult {
  processedData: FloorplanProcessedData;
  stats?: { entityCount: number; layerCount: number; parseTimeMs: number };
  /** ADR-635 Φ3 — Revit-style import warnings (skipped/failed/clamped entities). */
  warnings?: string[];
}

/**
 * Determine if file type is supported and which type it is.
 * ADR-866 §2.10.9 — ο κανόνας ζει στο `floorplan-processability` (τον ρωτά και ο πελάτης).
 */
export function getFileType(ext: string): FloorplanProcessKind | null {
  return floorplanProcessKindOf(ext);
}

/**
 * Download file from Storage, decompress if needed.
 */
export async function downloadFile(
  bucket: Bucket,
  storagePath: string,
): Promise<Buffer> {
  logger.info('Downloading from storage', { storagePath });

  const fileRef = bucket.file(storagePath);
  const [fileBuffer] = await fileRef.download();

  const [fileMeta] = await fileRef.getMetadata();
  const customMeta = (fileMeta.metadata ?? {}) as Record<string, unknown>;
  const isCompressed = customMeta.compressed === 'gzip';
  const rawBuffer = isCompressed ? gunzipSync(fileBuffer) : fileBuffer;

  logger.info('Downloaded', {
    bytes: fileBuffer.length,
    ...(isCompressed && { decompressed: rawBuffer.length }),
  });

  return rawBuffer;
}

/** Ό,τι δίνει η ανάγνωση ενός DXF — η σκηνή και τα διαγνωστικά της. */
export interface ParsedDxfScene {
  readonly scene: DxfSceneData;
  readonly encoding: string;
  readonly warnings: string[];
  readonly parseTimeMs: number;
}

/**
 * **Bytes DXF → σκηνή** — ο ΕΝΑΣ server-side parser (ADR-033). Τον καλούν η επεξεργασία κάτοψης ({@link processDxf})
 * **και** η εικόνα δημοσίευσης (ADR-922, `dxf-publish-raster.service`): δεύτερος parser θα έδινε δεύτερη ανάγνωση
 * του ίδιου σχεδίου.
 */
export async function parseDxfScene(
  rawBuffer: Buffer,
  userDrawingUnits: FileRecordData['userDrawingUnits'],
): Promise<ParsedDxfScene> {
  assertDxfPayload(rawBuffer);
  const parseStart = Date.now();

  const { encodingService } = await import(
    '@/subapps/dxf-viewer/io/encoding-service'
  );
  const { content, encoding } = encodingService.decodeBufferWithAutoDetect(rawBuffer);

  logger.info('Decoded', { encoding });

  const { DxfSceneBuilder } = await import(
    '@/subapps/dxf-viewer/utils/dxf-scene-builder'
  );
  // ADR-635 Φ3 — fault-tolerant, diagnostics-carrying build (never aborts on one bad entity).
  const { summarizeDiagnostics } = await import(
    '@/subapps/dxf-viewer/utils/dxf-import-diagnostics'
  );

  // ADR-716 Φ5 — ο server δεν βλέπει ΠΟΤΕ το wizard· διαβάζει τη ρητή ετυμηγορία από το
  // ίδιο το FileRecord που ήδη κατέβασε το route. Ίδια είσοδος ⇒ ίδια κλίμακα με τον client.
  const { scene, diagnostics } = DxfSceneBuilder.buildSceneWithDiagnostics(
    content,
    userDrawingUnits,
  );

  // N.0.2/N.18 — ΜΙΑ προβολή SceneModel → DxfSceneData, ίδια με τον client. Αν οι δύο
  // απέκλιναν, ο viewer θα έδειχνε άλλα layers από ό,τι σέρβιρε ο server.
  return {
    scene: toDxfSceneData(scene),
    encoding,
    warnings: summarizeDiagnostics(diagnostics),
    parseTimeMs: Date.now() - parseStart,
  };
}

/**
 * Process a DXF file: parse, compress scene, upload to Storage.
 */
export async function processDxf(
  rawBuffer: Buffer,
  fileData: FileRecordData,
  bucket: Bucket,
): Promise<ProcessResult> {
  const { scene: dxfSceneData, encoding, warnings, parseTimeMs } = await parseDxfScene(
    rawBuffer,
    fileData.userDrawingUnits,
  );

  const stats = {
    entityCount: dxfSceneData.entities.length,
    layerCount: Object.keys(dxfSceneData.layers).length,
    parseTimeMs,
  };

  // Save scene JSON to Storage (compressed)
  const processedDataPath = fileCompanionPath(fileData.storagePath, 'dxfProcessedScene');
  const processedJsonRaw = Buffer.from(JSON.stringify(dxfSceneData), 'utf-8');
  const processedJsonBuffer = gzipSync(processedJsonRaw);

  logger.info('Uploading compressed scene JSON to Storage', {
    processedDataPath,
    original: processedJsonRaw.length,
    compressed: processedJsonBuffer.length,
    reduction: `${((1 - processedJsonBuffer.length / processedJsonRaw.length) * 100).toFixed(0)}%`,
  });

  const processedFileRef = bucket.file(processedDataPath);
  await processedFileRef.save(processedJsonBuffer, {
    metadata: {
      contentType: 'application/json',
      cacheControl: 'private, max-age=31536000',
      metadata: { compressed: 'gzip', originalSize: String(processedJsonRaw.length) },
    },
  });

  const processedData: FloorplanProcessedData = {
    fileType: 'dxf',
    processedDataPath,
    sceneStats: stats,
    bounds: dxfSceneData.bounds,
    processedAt: Date.now(),
    originalSize: rawBuffer.length,
    processedSize: processedJsonBuffer.length,
    encoding,
  };

  logger.info('DXF parsed', { stats, ...(warnings.length > 0 && { warnings }) });

  return { processedData, stats, warnings };
}

/**
 * Process a PDF file (metadata only — full rendering requires PDF library).
 */
export function processPdf(fileBuffer: Buffer): ProcessResult {
  const processedData: FloorplanProcessedData = {
    fileType: 'pdf',
    processedAt: Date.now(),
    originalSize: fileBuffer.length,
  };

  logger.info('PDF marked as processed');
  return { processedData };
}
