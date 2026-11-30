/**
 * =============================================================================
 * DXF THUMBNAIL RENDER — ο προσαρμογέας των Cloud Functions (ADR-922 §3.12)
 * =============================================================================
 *
 * Η σειρά και οι κρίσεις ζουν στον **προβαλλόμενο** πυρήνα `renderDxfThumbnailWith`
 * (`src/services/dxf-raster/dxf-thumbnail-render-core.ts` — ο ίδιος που τρέχει το Next self-heal). Εδώ μόνο οι θύρες
 * I/O των Functions: κάδοι (θέση εγγραφής · κανονικός), Firestore (Admin SDK, transaction CAS), ραστεροποιητής.
 *
 * Το καλούν το `onDxfProcessedFinalize` (εισαγωγή) και η ουρά `dxfThumbnailRefresh` (κάθε νέο `revision`).
 *
 * @module functions/storage/dxf-thumbnail-render
 * @enterprise ADR-922 §3.12 · ADR-895 Α7 (κάδος) · ADR-874 (προβολή)
 */

import * as functions from 'firebase-functions/v1';
import * as admin from 'firebase-admin';

import { COLLECTIONS } from '../config/firestore-collections';
import { generateOpaqueToken } from '../config/enterprise-id';
import {
  rasterizeDxfScene,
  DXF_THUMBNAIL_WIDTH,
  DXF_THUMBNAIL_HEIGHT,
} from '../shared/dxf-raster-generator';
import {
  mayStampThumbnail,
  sceneRevisionOf,
  type ThumbnailObjectRef,
} from '../generated/services/dxf-raster/dxf-thumbnail-recipe';
import {
  firebaseDownloadUrl,
  renderDxfThumbnailWith,
  thumbnailStampFields,
  type DxfThumbnailRenderOutcome,
  type DxfThumbnailRenderPorts,
} from '../generated/services/dxf-raster/dxf-thumbnail-render-core';
import { readPlanViewSourcesOfFile } from '../generated/services/dxf-raster/plan-view-sources';
import { fileStorageBucketNameOf } from '../generated/lib/files/file-storage-placement';
import { fileStorageBucketNames } from './file-record-bucket';
import { functionsCadFontBytesOf } from '../shared/cad-font-root';

type FileRecordData = Record<string, unknown>;

export interface RenderDxfThumbnailArgs {
  readonly fileId: string;
  /** Η εγγραφή όπως διαβάστηκε από τον καλούντα (σχέδιο απόδοσης). */
  readonly record: FileRecordData;
  /**
   * Ο κάδος του πρωτοτύπου όταν τον ξέρει ήδη το έναυσμα (`object.bucket`, ADR-895 Α7). Απών ⇒ από τη θέση της
   * εγγραφής (`storagePlacement`) — ποτέ σιωπηλά «ο κανονικός».
   */
  readonly originalBucketName?: string;
}

function bucketOf(ref: ThumbnailObjectRef, args: RenderDxfThumbnailArgs) {
  if (ref.home === 'client-default') return admin.storage().bucket();
  return admin.storage().bucket(args.originalBucketName ?? fileStorageBucketNameOf(args.record, fileStorageBucketNames()));
}

function portsOf(args: RenderDxfThumbnailArgs): DxfThumbnailRenderPorts {
  const db = admin.firestore();
  const ref = db.collection(COLLECTIONS.FILES).doc(args.fileId);
  return {
    download: async (source) => (await bucketOf(source, args).file(source.path).download())[0],
    rasterize: (scene) => rasterizeDxfScene(scene, { width: DXF_THUMBNAIL_WIDTH, height: DXF_THUMBNAIL_HEIGHT }),
    fontBytesOf: functionsCadFontBytesOf,
    viewSources: () => readPlanViewSourcesOfFile(db, args.fileId, args.record),
    currentRevision: async () => {
      const snap = await ref.get();
      return snap.exists ? sceneRevisionOf(snap.data() as FileRecordData) : undefined;
    },
    upload: async (target, png) => {
      const bucket = bucketOf(target, args);
      const token = generateOpaqueToken();
      await bucket.file(target.path).save(png, {
        contentType: 'image/png',
        resumable: false,
        metadata: {
          cacheControl: 'public, max-age=3600',
          metadata: { firebaseStorageDownloadTokens: token, derivedFrom: args.fileId, source: 'dxf-thumbnail-render' },
        },
      });
      return firebaseDownloadUrl(bucket.name, target.path, token);
    },
    stamp: (stamp) =>
      db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists || !mayStampThumbnail(snap.data() as FileRecordData, stamp.thumbnailSourceRevision)) return false;
        tx.update(ref, { ...thumbnailStampFields(stamp), thumbnailUpdatedAt: admin.firestore.FieldValue.serverTimestamp() });
        return true;
      }),
  };
}

/** **Το σώμα των Functions.** Πετά σε αποτυχία ανάγνωσης/απόδοσης (ο καλών αποφασίζει αν ξαναδοκιμάζει). */
export async function renderDxfThumbnail(args: RenderDxfThumbnailArgs): Promise<DxfThumbnailRenderOutcome> {
  const outcome = await renderDxfThumbnailWith(args.fileId, args.record, portsOf(args));
  functions.logger.info('DXF thumbnail render', { fileId: args.fileId, ...outcome });
  return outcome;
}
