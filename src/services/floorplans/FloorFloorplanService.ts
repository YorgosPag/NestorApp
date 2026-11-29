'use client';

/**
 * =============================================================================
 * 🏢 ENTERPRISE Floor Floorplan Service (V2)
 * =============================================================================
 *
 * Manages floor-level floorplan files using the Enterprise File Storage pattern.
 * Uses FileRecordService for metadata and canonical storage paths.
 *
 * @module services/floorplans/FloorFloorplanService
 * @version 2.0.0
 * @enterprise ADR-031 - Canonical File Storage System
 *
 * Storage Pattern:
 * - Firestore: `files` collection (FileRecord documents)
 * - Storage: `companies/{companyId}/projects/{projectId}/entities/floor/{floorId}/domains/construction/categories/floorplans/files/{fileId}.{dxf|pdf|png|json}`
 *   — the ORIGINAL (gzip DXF / PDF) since ADR-922 §3.10; scene JSON only when there is no original.
 *
 * @see FileRecordService for the core file operations
 */

import { ENTITY_TYPES, FILE_DOMAINS, FILE_CATEGORIES, FLOORPLAN_PURPOSES } from '@/config/domain-constants';
import { resolveFloorplanFileIdentity } from '@/features/floorplan-import/utils/floorplan-upload-config';
import { INITIAL_SELECTION } from '@/features/floorplan-import/hooks/floorplan-import-types';
import { storedFloorLabel } from '@/lib/floor/floor-label-bundle';
import { FileRecordService } from '@/services/file-record.service';
import {
  FloorplanSaveOrchestrator,
  resolveFloorplanUpload,
  type FloorplanUploadSpec,
} from '@/services/floorplans/floorplan-save-orchestrator';
import type { SceneModel } from '@/subapps/dxf-viewer/types/scene';
import type { SceneUnits } from '@/subapps/dxf-viewer/utils/scene-units';
import { fileDisplayUrl } from '@/lib/files/file-display-url';
import type { FileRecord } from '@/types/file-record';
import { Logger, LogLevel, DevNullOutput } from '@/subapps/dxf-viewer/settings/telemetry/Logger';
import { getErrorMessage } from '@/lib/error-utils';
import { dataUrlToBlob } from '@/lib/data-url-utils';
// 🏢 ENTERPRISE: Centralized real-time service for cross-page sync
import { RealtimeService } from '@/services/realtime';

// =============================================================================
// 🏢 ENTERPRISE LOGGER CONFIGURATION
// =============================================================================

const floorplanLogger = new Logger({
  level: process.env.NODE_ENV === 'production' ? LogLevel.ERROR : LogLevel.DEBUG,
  prefix: '[FloorFloorplan]',
  output: process.env.NODE_ENV === 'production' ? new DevNullOutput() : undefined
});

// ============================================================================
// TYPES
// ============================================================================

/**
 * 🏢 ENTERPRISE: Floor floorplan data structure
 */
export interface FloorFloorplanData {
  /** Building ID that contains this floor */
  buildingId: string;
  /** Floor ID */
  floorId: string;
  /** Floor number for display */
  floorNumber: number;
  /** Floorplan type */
  type: 'floor';
  /** Original filename */
  fileName: string;
  /** Upload timestamp */
  timestamp: number;
  /** File type discriminator */
  fileType?: 'dxf' | 'pdf' | 'image';
  /** DXF scene data (present for DXF files) */
  scene?: SceneModel | null;
  /** PDF image URL (present for PDF files) */
  pdfImageUrl?: string;
  /** PDF dimensions (present for PDF files) */
  pdfDimensions?: { width: number; height: number } | null;
  /** FileRecord ID (for Enterprise pattern) */
  fileRecordId?: string;
  /**
   * 🏢 V3 ADR-240: Path to processed scene JSON in Storage.
   * When set, FloorplanGallery uses PATH B (authenticated /api/floorplans/scene)
   * instead of trying to parse the raw DXF file client-side.
   */
  processedDataPath?: string;
  /**
   * ADR-922 §3.10 — URL of the stored bytes (original DXF, gzip or not, or a scene JSON) when there is no
   * processed scene yet. The ONE reader (`loadSceneFromBytes`, via FloorplanGallery PATH C) decides the format
   * from the bytes — this service no longer downloads/parses on its own.
   */
  sourceUrl?: string;
}

/**
 * Parameters for saving a floor floorplan
 */
export interface SaveFloorplanParams {
  /** Company ID (REQUIRED for Enterprise pattern) */
  companyId: string;
  /** Project ID (optional but recommended) */
  projectId?: string;
  /** Building ID */
  buildingId: string;
  /** Floor ID */
  floorId: string;
  /** Floor number for display */
  floorNumber?: number;
  /** Το όνομα ορόφου όπως το βλέπει ο άνθρωπος (`storedFloorLabel`) — γίνεται `entityLabel` του αρχείου. */
  floorName?: string;
  /** Floorplan data */
  data: FloorFloorplanData;
  /** User ID who created this */
  createdBy: string;
  /** The user's ORIGINAL file (DXF or PDF) — what is stored (ADR-922 §3.10); preferred over scene/pdfImageUrl */
  originalFile?: File;
  /** ADR-716 Φ5 — the engineer's explicit drawing units; stored on the FileRecord for every later re-parse */
  userDrawingUnits?: SceneUnits;
}

/**
 * Parameters for loading a floor floorplan
 */
export interface LoadFloorplanParams {
  /** Company ID (REQUIRED) */
  companyId: string;
  /** Floor ID */
  floorId: string;
}

// ============================================================================
// SERVICE IMPLEMENTATION
// ============================================================================

export class FloorFloorplanService {
  /**
   * **Ποιο αρχείο είναι η κάτοψη ορόφου** — κάτοχος, οντότητα, σκοπός, ονοματοδοσία. ΜΙΑ δήλωση για
   * PDF/εικόνα και DXF (ήταν δίδυμο μπλοκ, CHECK 3.28 · ADR-866 §2.6.8).
   */
  private static saveIdentity(params: SaveFloorplanParams) {
    // 🔑 Ο ΕΝΑΣ κανόνας ταυτότητας του οδηγού (ADR-202): ετικέτα = όνομα ορόφου, γονέας = το κτίριο.
    //    Ήταν τρίτος ιδιοκτήτης με «Όροφος N» στον κώδικα, `floor-N` ως περιγραφή και κανένα `linkedTo`.
    const identity = resolveFloorplanFileIdentity({
      ...INITIAL_SELECTION,
      floorplanType: 'floor',
      projectId: params.projectId ?? null,
      buildingId: params.buildingId,
      floorId: params.floorId,
      floorName: params.floorName ?? storedFloorLabel({ number: params.data.floorNumber ?? 0 }),
    });
    if (!identity?.entityLabel) {
      throw new Error(`Floor floorplan identity unresolved for floor ${params.floorId}`);
    }
    return {
      companyId: params.companyId,
      projectId: params.projectId,
      entityType: identity.entityType,
      entityId: identity.entityId,
      purpose: identity.purpose,
      entityLabel: identity.entityLabel,
      ...(identity.linkedTo ? { linkedTo: identity.linkedTo } : {}),
      createdBy: params.createdBy,
    };
  }

  /**
   * **Οι κατόψεις ενός ορόφου** — η ΜΙΑ αναζήτηση (ήταν τέσσερα δίδυμα μπλοκ, CHECK 3.28 · ADR-866 §2.6.8).
   * Χωρίς `purpose` ⇒ και τα αρχεία πριν το ADR-202 που δεν τον έχουν.
   * Index: entityType + entityId + status + companyId + domain + category (+ purpose) + isDeleted
   */
  private static floorplanRecords(companyId: string, floorId: string, purpose?: string): Promise<FileRecord[]> {
    return FileRecordService.getFilesByEntity(ENTITY_TYPES.FLOOR, floorId, {
      custody: { companyId },
      domain: FILE_DOMAINS.CONSTRUCTION,
      category: FILE_CATEGORIES.FLOORPLANS,
      ...(purpose ? { purpose } : {}),
    });
  }

  /**
   * **Τι ανεβαίνει για τον όροφο** — το πρωτότυπο (DXF/PDF), όπως ακίνητο και κτίριο (ADR-922 §3.11).
   * Η απόφαση είναι η ΜΙΑ `resolveFloorplanUpload`· εδώ μένει μόνο η παλιά ειδική περίπτωση «PDF αποδομένο
   * σε PNG data URL χωρίς πρωτότυπο».
   */
  private static uploadOf(params: SaveFloorplanParams): { fileName: string; spec: FloorplanUploadSpec } | null {
    const { data, originalFile, floorId } = params;
    const isPdfImageOnly = !originalFile && !!data.pdfImageUrl && (data.fileType === 'pdf' || !data.scene);
    if (isPdfImageOnly && data.pdfImageUrl) {
      const blob = dataUrlToBlob(data.pdfImageUrl);
      const fileName = data.fileName || `floor_${floorId}_floorplan.png`;
      const file = new File([blob], fileName, { type: blob.type });
      return { fileName, spec: { ext: 'png', contentType: 'image/png', payload: { kind: 'raw-file', file } } };
    }
    const spec = resolveFloorplanUpload({ originalFile, scene: data.scene });
    if (!spec) return null;
    return { fileName: originalFile?.name || data.fileName || `floor_${floorId}_floorplan.json`, spec };
  }

  /**
   * 🏢 ENTERPRISE: Save floor floorplan using FileRecordService
   *
   * Flow (ADR-202 orchestrator):
   * 1. Create FileRecord with status: pending
   * 2. Upload the ORIGINAL (gzip DXF / PDF) — or, without one, the scene — at the canonical path
   * 3. Finalize FileRecord with downloadUrl
   * 4. Ask the server to process the original (APS model) — the floor viewer reads it meanwhile
   *
   * @returns Το id του FileRecord που γεννήθηκε, ή `null` σε αποτυχία. ADR-714 §2.9: ο καλών που
   *   θέλει να ανοίξει την κάτοψη στον καμβά χρειάζεται **αυτή** την ταυτότητα εγγράφου — χωρίς
   *   αυτήν η εισαγωγή κληρονομούσε το αρχείο του ανοιχτού επιπέδου και το υπεργράφε.
   */
  static async saveFloorplan(params: SaveFloorplanParams): Promise<string | null> {
    const { buildingId, floorId } = params;

    try {
      const upload = FloorFloorplanService.uploadOf(params);
      if (!upload) {
        floorplanLogger.warn('Floor floorplan save: no original file, scene or image', { buildingId, floorId });
        return null;
      }

      // 🏢 ENTERPRISE: Delegate to centralized FloorplanSaveOrchestrator (ADR-202)
      const result = await FloorplanSaveOrchestrator.save({
        ...FloorFloorplanService.saveIdentity(params),
        originalFilename: upload.fileName,
        ext: upload.spec.ext,
        contentType: upload.spec.contentType,
        payload: upload.spec.payload,
        // ADR-716 Φ5 — η μονάδα ταξιδεύει μαζί με το πρωτότυπο: το re-parse στον server την τιμά.
        userDrawingUnits: params.userDrawingUnits,
      });

      floorplanLogger.info('Enterprise save complete for floor', {
        floorId, buildingId, fileId: result.fileId, ext: upload.spec.ext,
      });

      // 🏢 ENTERPRISE: Centralized Real-time Service (cross-page sync)
      RealtimeService.dispatch('FLOORPLAN_CREATED', {
        floorplanId: result.fileId,
        floorplan: { name: upload.fileName, entityType: ENTITY_TYPES.FLOOR, entityId: floorId },
        timestamp: Date.now(),
      });

      return result.fileId;
    } catch (error) {
      floorplanLogger.error(`Error saving floor floorplan`, {
        buildingId,
        floorId,
        error: getErrorMessage(error)
      });
      return null;
    }
  }

  /**
   * 🏢 ENTERPRISE: Load floor floorplan from FileRecordService
   *
   * Strategy:
   * 1. Query `files` collection for floor floorplans
   * 2. Download scene JSON from Storage
   * 3. Return FloorFloorplanData
   */
  static async loadFloorplan(params: LoadFloorplanParams): Promise<FloorFloorplanData | null> {
    const { companyId, floorId } = params;

    try {
      floorplanLogger.debug(`loadFloorplan START floorId="${floorId}" companyId="${companyId}"`);

      // Query files collection for this floor's floorplans
      // 🏢 ENTERPRISE: Using positional args as per FileRecordService API
      // 🏢 FIX: Include domain to match the existing Firestore composite index
      // Index: entityType + entityId + status + companyId + domain + category + purpose + isDeleted
      let fileRecords = await FloorFloorplanService.floorplanRecords(companyId, floorId, FLOORPLAN_PURPOSES.FLOOR);

      // 🏢 ENTERPRISE: Fallback — files uploaded via EntityFilesManager before ADR-202
      // may not have purpose set. Query without purpose filter to catch them.
      if (!fileRecords || fileRecords.length === 0) {
        floorplanLogger.info('No records with purpose=floor-floorplan, trying without purpose filter');
        fileRecords = await FloorFloorplanService.floorplanRecords(companyId, floorId);
      }

      // 🔗 ENTERPRISE: Cross-entity linked files fallback (e.g., unit floorplan linked to floor)
      if (!fileRecords || fileRecords.length === 0) {
        floorplanLogger.info('No direct records, trying cross-entity linked files');
        const linkedFiles = await FileRecordService.getLinkedFiles(
          ENTITY_TYPES.FLOOR,
          floorId,
          { companyId }
        );
        fileRecords = linkedFiles.filter(f =>
          f.domain === FILE_DOMAINS.CONSTRUCTION &&
          f.category === FILE_CATEGORIES.FLOORPLANS
        );
      }

      floorplanLogger.debug('Query result', { count: fileRecords?.length ?? 0 });

      if (!fileRecords || fileRecords.length === 0) {
        floorplanLogger.info(`No FileRecord found for floor floorId="${floorId}" companyId="${companyId}"`);
        return null;
      }

      // Get the most recent floorplan
      const fileRecord = fileRecords[0];

      // Check file type from extension or contentType
      const ext = fileRecord.ext?.toLowerCase() || '';
      const contentType = fileRecord.contentType?.toLowerCase() || '';
      const isPdf = ext === 'pdf' || contentType.includes('pdf');
      const isImage = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'svg'].includes(ext)
                   || contentType.startsWith('image/');
      // DXF scene JSON = not PDF and not image (saved by DXF wizard as application/json)
      const isDxfScene = !isPdf && !isImage;

      const descriptors = (fileRecord as FileRecord & { descriptors?: string[] }).descriptors;
      // New format: ["floor-N"] — descriptor[0] starts with "floor-"
      // Old format: [buildingId, "floor-N"] — descriptor[0] is an opaque ID
      const desc0 = Array.isArray(descriptors) ? descriptors[0] || '' : '';
      const isNewDescriptorFormat = desc0.startsWith('floor-');
      const buildingId = isNewDescriptorFormat ? '' : desc0;
      const floorNumberDescriptor = isNewDescriptorFormat
        ? desc0
        : (Array.isArray(descriptors) ? descriptors[1] || '' : '');
      const floorNumber = parseInt(floorNumberDescriptor.replace('floor-', ''), 10) || 0;

      // Helper: build timestamp from FileRecord
      const getTimestamp = (): number => {
        if (typeof fileRecord.createdAt === 'string') return new Date(fileRecord.createdAt).getTime();
        if (fileRecord.createdAt instanceof Date) return fileRecord.createdAt.getTime();
        return Date.now();
      };

      // 🏢 ENTERPRISE: PDF and image floorplans — return downloadUrl directly
      if (isPdf || isImage) {
        floorplanLogger.debug(`Loaded ${isPdf ? 'PDF' : 'image'} floorplan`, { floorId, fileId: fileRecord.id, ext });
        return {
          buildingId,
          floorId,
          floorNumber,
          type: 'floor',
          fileName: fileRecord.originalFilename,
          timestamp: getTimestamp(),
          fileType: isPdf ? 'pdf' : 'image',
          pdfImageUrl: fileRecord.downloadUrl,
          fileRecordId: fileRecord.id,
        };
      }

      // ── V3 pattern (ADR-240): raw DXF + processedDataPath in Storage ──
      // FloorplanGallery will load scene via /api/floorplans/scene (PATH B)
      if (ext === 'dxf' && fileRecord.processedData?.processedDataPath) {
        floorplanLogger.debug('V3 DXF with processedDataPath — delegating scene load to FloorplanGallery PATH B', {
          fileId: fileRecord.id,
          processedDataPath: fileRecord.processedData.processedDataPath,
        });
        return {
          buildingId,
          floorId,
          floorNumber,
          type: 'floor',
          fileName: fileRecord.originalFilename,
          timestamp: getTimestamp(),
          fileType: 'dxf',
          scene: null,
          fileRecordId: fileRecord.id,
          processedDataPath: fileRecord.processedData.processedDataPath,
        };
      }

      // ── Not processed yet: original DXF (gzip or not) or a stored scene JSON ──
      // ADR-922 §3.10 — ΔΕΝ κατεβάζουμε/αναλύουμε εδώ: ήταν δίδυμο του ΕΝΟΣ αναγνώστη, τυφλό στο gzip
      // (`safeJsonParse` πάνω σε gzip ⇒ σιωπηλό «καμία κάτοψη»). Δίνουμε το URL· το FloorplanGallery (PATH C,
      // `loadSceneFromBytes`) κρίνει τη μορφή από τα bytes — και η επεξεργασία στον server ήδη ζητήθηκε στο ανέβασμα.
      const sourceUrl = fileDisplayUrl(fileRecord);
      if (!sourceUrl) {
        floorplanLogger.warn('No readable URL for DXF floorplan', { floorId, fileId: fileRecord.id });
        return null;
      }

      return {
        buildingId,
        floorId,
        floorNumber,
        type: 'floor',
        fileName: fileRecord.originalFilename,
        timestamp: getTimestamp(),
        fileType: 'dxf',
        scene: null,
        fileRecordId: fileRecord.id,
        sourceUrl,
      };
    } catch (error) {
      floorplanLogger.error('EXCEPTION in loadFloorplan', error);
      return null;
    }
  }

  /**
   * 🏢 ENTERPRISE: Check if floor floorplan exists
   */
  static async hasFloorplan(companyId: string, floorId: string): Promise<boolean> {
    try {
      // 🏢 FIX: Include domain to match the existing Firestore composite index
      // Index: entityType + entityId + status + companyId + domain + category + purpose + isDeleted
      const fileRecords = await FloorFloorplanService.floorplanRecords(companyId, floorId, FLOORPLAN_PURPOSES.FLOOR);

      return fileRecords && fileRecords.length > 0;
    } catch (error) {
      floorplanLogger.warn(`Error checking floor floorplan`, {
        floorId,
        error: getErrorMessage(error)
      });
      return false;
    }
  }

  /**
   * 🏢 ENTERPRISE: Delete floor floorplan (soft delete via FileRecordService)
   * @param companyId - Company ID
   * @param floorId - Floor ID
   * @param deletedBy - User ID who is deleting (REQUIRED for trash audit)
   */
  static async deleteFloorplan(companyId: string, floorId: string, deletedBy: string): Promise<boolean> {
    try {
      // 🏢 FIX: Include domain to match the existing Firestore composite index
      // Index: entityType + entityId + status + companyId + domain + category + purpose + isDeleted
      const fileRecords = await FloorFloorplanService.floorplanRecords(companyId, floorId, FLOORPLAN_PURPOSES.FLOOR);

      if (!fileRecords || fileRecords.length === 0) {
        return true; // Nothing to delete
      }

      // Move to trash all floorplans for this floor
      for (const fileRecord of fileRecords) {
        await FileRecordService.moveToTrash(fileRecord.id, 'company', deletedBy);
      }

      floorplanLogger.info(`Deleted floor floorplan(s)`, { floorId, count: fileRecords.length });

      // 🏢 ENTERPRISE: Centralized Real-time Service (cross-page sync)
      RealtimeService.dispatch('FLOORPLAN_DELETED', {
        floorplanId: floorId,
        timestamp: Date.now(),
      });

      return true;
    } catch (error) {
      floorplanLogger.error(`Error deleting floor floorplan`, {
        floorId,
        error: getErrorMessage(error)
      });
      return false;
    }
  }

  // ============================================================================
  // 🏢 LEGACY COMPATIBILITY: Old signature support
  // ============================================================================

  /**
   * @deprecated Use loadFloorplan({ companyId, floorId }) instead
   * Legacy signature for backward compatibility with existing code
   */
  static async loadFloorplanLegacy(buildingId: string, floorId: string): Promise<FloorFloorplanData | null> {
    floorplanLogger.warn(`Using deprecated loadFloorplanLegacy - migrate to new API with companyId`);
    // Cannot load without companyId - return null
    // This is a breaking change but necessary for Enterprise pattern
    return null;
  }
}
