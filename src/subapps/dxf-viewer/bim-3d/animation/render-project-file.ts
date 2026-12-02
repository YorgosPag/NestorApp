'use client';

/**
 * ADR-957 §3.7 — **η απόδοση κίνησης γίνεται αρχείο του ΕΡΓΟΥ.**
 *
 * Ήταν σκέτο `uploadBytes` σε ιδιωτική διαδρομή (`bim_animations/…/renders`), χωρίς `FileRecord`: δεν φαινόταν στα
 * αρχεία του έργου, δεν είχε εξώφυλλο, ιστορικό, κάδο ή κοινή χρήση, και η λήψη ήταν `<a href>` σε ξένο domain.
 * Τώρα περνά από τον **ΕΝΑ** αγωγό αρχείων οντότητας (`uploadEntityFile`: pending → resumable → εξώφυλλο → ready),
 * στην **ίδια** θέση με την καρτέλα «Βίντεο» του έργου (`project-files-tab.tsx`) — πρακτική Autodesk Docs / Drive:
 * τα παραγόμενα του έργου ζουν στον φάκελο του έργου.
 *
 * 🔑 **`purpose: 'video'` και όχι δικός σκοπός**: η καρτέλα φιλτράρει με `buildPurposeFilter('video')`, και το `'video'`
 * δεν είναι meta-σκοπός ⇒ με `'bim-animation-render'` το αρχείο **δεν θα φαινόταν**. Το «ποια κίνηση το γέννησε»
 * το κρατά η δουλειά απόδοσης (`RenderJob.outputAssetId = fileId`), όχι ο σκοπός.
 */

import { ENTITY_TYPES, FILE_CATEGORIES, FILE_DOMAINS } from '@/config/domain-constants';
import { uploadEntityFile, type EntityFileUploadSpec } from '@/services/filesystem/upload-entity-file';

/** Ο σκοπός της καρτέλας «Βίντεο» του έργου — ΙΔΙΟΣ με `PROJECT_MEDIA.videos.purpose`. */
const PROJECT_VIDEO_PURPOSE = 'video';
const RENDER_MIME = 'video/mp4';

export interface RenderUploader {
  readonly userId: string;
  readonly displayName?: string;
}

export interface PublishRenderInput {
  readonly blob: Blob;
  readonly companyId: string;
  readonly projectId: string;
  readonly uploader: RenderUploader;
  /** Το όνομα της κίνησης — γίνεται τίτλος του αρχείου και όνομα της λήψης. */
  readonly animationName: string;
}

/** Το spec του αγωγού — εξάγεται για να ελέγχεται η θέση του αρχείου χωρίς δίκτυο. */
export function renderFileSpec(input: Omit<PublishRenderInput, 'blob'>): EntityFileUploadSpec {
  return {
    custody: { companyId: input.companyId },
    projectId: input.projectId,
    entityType: ENTITY_TYPES.PROJECT,
    entityId: input.projectId,
    domain: FILE_DOMAINS.CONSTRUCTION,
    category: FILE_CATEGORIES.VIDEOS,
    purpose: PROJECT_VIDEO_PURPOSE,
    createdBy: input.uploader.userId,
    uploaderName: input.uploader.displayName,
    customTitle: input.animationName,
  };
}

/** Ανεβάζει την απόδοση ως `FileRecord` του έργου και επιστρέφει το `fileId`. Πετά σε αποτυχία. */
export async function publishRenderAsProjectFile(input: PublishRenderInput): Promise<string> {
  const file = new File([input.blob], `${input.animationName}.mp4`, { type: RENDER_MIME });
  const { fileId } = await uploadEntityFile(renderFileSpec(input), file);
  return fileId;
}
