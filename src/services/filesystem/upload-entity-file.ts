'use client';

/**
 * @fileoverview **ΤΟ ΑΝΕΒΑΣΜΑ ΕΝΟΣ ΑΡΧΕΙΟΥ ΟΝΤΟΤΗΤΑΣ** — ο κανονικός αγωγός (ADR-054 · ADR-191 · ADR-292 · ADR-293), ως συνάρτηση.
 * @related components/shared/files/hooks/useFileUpload.ts · services/filesystem/file-mutation-gateway.ts
 * @module services/filesystem/upload-entity-file
 *
 * 🔑 **Εξήχθη όταν χρειάστηκε δεύτερος καταναλωτής** (N.0.2 · ADR-864 §18.4 Δ1): τα βήματα Α-Γ ζούσαν
 * **μέσα** στο `useFileUpload`, δεμένα στον διαχειριστή αρχείων (σημεία εισόδου, ειδοποιήσεις, ανανέωση
 * λίστας). Το υπογεγραμμένο έντυπο κλειστής διάθεσης χρειάζεται **τον ίδιο** αγωγό **και την ταυτότητα του
 * αρχείου** (`fileId`) που ο hook δεν επέστρεφε. Αντίγραφο των τριών βημάτων θα ήταν δεύτερος αγωγός.
 *
 * | Βήμα | Τι |
 * |---|---|
 * | Α | `FileRecord` σε `pending` — η διαδρομή αποθήκευσης **γεννιέται από τον διακομιστή** (`buildStoragePath`) |
 * | Β | bytes στο Storage (+ μικρογραφία εικόνας/PDF και εξώφυλλο βίντεο, μη μπλοκάροντα) |
 * | Γ | `ready` με `downloadUrl` + μέγεθος |
 *
 * ⚠️ Ο έλεγχος ταυτότητας (`validateUploadAuth`) **δεν** είναι εδώ: ο καλών διαλέγει πώς λέει την άρνηση.
 */

import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';

import type { EntityType, FileCategory, FileDomain } from '@/config/domain-constants';
import { storage } from '@/lib/firebase';
import { fileCompanionPath } from '@/lib/files/file-companion-objects';
import type { FileCustody } from '@/lib/files/file-custody';
import { VIDEO_POSTER_MIME, captureVideoPosterFrame } from '@/lib/media/video-poster-frame';
import { custodyKindOfScope } from '@/lib/workspace/custody-scope';
import { createModuleLogger } from '@/lib/telemetry';
import { buildThumbnailPath, generateUploadThumbnail } from '@/components/shared/files/utils/generate-upload-thumbnail';
import {
  createPendingFileRecordWithPolicy,
  finalizeFileRecordWithPolicy,
} from '@/services/filesystem/file-mutation-gateway';
import { getFileExtension } from '@/services/upload';
import { uploadResumableToUrl, type ResumableUploadProgress } from '@/services/upload/utils/resumable-upload';

const logger = createModuleLogger('upload-entity-file');

/** Η αναμονή διάδοσης Firestore πριν το Storage — οι κανόνες αποθήκευσης διαβάζουν το `FileRecord`. */
const FIRESTORE_PROPAGATION_MS = 300;

export interface EntityFileUploadSpec {
  /** **Ποιος κατέχει** το αρχείο (ADR-866 §5.2) — ορίζει ρίζα Storage **και** διαμέρισμα Firestore. */
  readonly custody: FileCustody;
  readonly projectId?: string;
  readonly entityType: EntityType;
  readonly entityId: string;
  readonly domain: FileDomain;
  readonly category: FileCategory;
  readonly entityLabel?: string;
  readonly purpose?: string;
  readonly levelFloorId?: string;
  readonly createdBy: string;
  readonly uploaderName?: string;
  readonly customTitle?: string;
  /**
   * **Ταυτότητα από τον καλούντα** (ADR-900 §3.8.3) — π.χ. από το περιεχόμενο (`content-addressed-upload.ts`).
   * Απούσα ⇒ νέα τυχαία. ⚠️ Ποτέ ταυτότητα εγγραφής που **υπάρχει**: οι κανόνες δέχονται γέννηση μόνο σε κενό
   * (`resource == null`), άρα η κλήση θα αποτύγχανε — ο καλών κρίνει πρώτα την ύπαρξη.
   */
  readonly fileId?: string;
  /** Ακατέργαστη πρόοδος των bytes (βήμα Β) — αρχεία εκατοντάδων MB (BIM, βίντεο) δεν περιμένουν «στα τυφλά». */
  readonly onProgress?: (progress: ResumableUploadProgress) => void;
}

interface UploadedEntityFile {
  readonly fileId: string;
  readonly displayName: string | undefined;
}

async function uploadThumbnail(file: File, storagePath: string): Promise<string | undefined> {
  try {
    const thumbBlob = await generateUploadThumbnail(file, file.type);
    if (!thumbBlob) return undefined;
    const thumbRef = ref(storage, buildThumbnailPath(storagePath));
    await uploadBytes(thumbRef, thumbBlob, { contentType: 'image/webp' });
    return await getDownloadURL(thumbRef);
  } catch (thumbErr) {
    logger.warn('Thumbnail generation failed (non-blocking)', { error: String(thumbErr) });
    return undefined;
  }
}

/**
 * 🖼️ **Το εξώφυλλο ενός βίντεο** — ένα καρέ σε πλήρη ανάλυση, δίπλα στο πρωτότυπο (ADR-907 §10.8).
 *
 * 🔑 Η διαδρομή βγαίνει από το **μητρώο συνοδευτικών**, και ο διακομιστής τη **ξαναπαράγει** από τη διαδρομή του βίντεο
 * όταν δημοσιεύει — γι' αυτό εδώ **δεν** γράφεται κανένας δείκτης στην εγγραφή: δείκτης γραμμένος από πελάτη θα ήταν
 * διαδρομή που ο διακομιστής δεν μπορεί να εμπιστευτεί. Μη μπλοκάρον: χωρίς καρέ η αγγελία δείχνει ουδέτερο πλαίσιο.
 */
async function uploadVideoPoster(file: File, storagePath: string): Promise<void> {
  if (!file.type.startsWith('video/')) return;
  try {
    const frame = await captureVideoPosterFrame(file);
    if (frame === null) return;
    const posterRef = ref(storage, fileCompanionPath(storagePath, 'videoPoster'));
    await uploadBytes(posterRef, frame, { contentType: VIDEO_POSTER_MIME });
  } catch (posterErr) {
    logger.warn('Video poster generation failed (non-blocking)', { error: String(posterErr) });
  }
}

/** **Ένα αρχείο, τρία βήματα.** Πετά σε αποτυχία — ο καλών μετρά επιτυχίες/αποτυχίες όπως θέλει. */
export async function uploadEntityFile(spec: EntityFileUploadSpec, file: File): Promise<UploadedEntityFile> {
  const { fileId, storagePath, displayName } = await createPendingFileRecordWithPolicy({
    ...spec.custody,
    projectId: spec.projectId,
    entityType: spec.entityType,
    entityId: spec.entityId,
    domain: spec.domain,
    category: spec.category,
    entityLabel: spec.entityLabel,
    purpose: spec.purpose,
    ...(spec.levelFloorId ? { levelFloorId: spec.levelFloorId } : {}),
    originalFilename: file.name,
    ext: getFileExtension(file.name),
    contentType: file.type,
    createdBy: spec.createdBy,
    uploaderName: spec.uploaderName,
    customTitle: spec.customTitle,
    ...(spec.fileId ? { fileId: spec.fileId } : {}),
  });

  await new Promise((resolve) => setTimeout(resolve, FIRESTORE_PROPAGATION_MS));
  await transferAndFinalizeEntityFile({ fileId, storagePath, custody: spec.custody, onProgress: spec.onProgress }, file);
  return { fileId, displayName };
}

/**
 * **Βήματα Β + Γ** — bytes στη διαδρομή της εγγραφής και `pending → ready`. Εξήχθη ώστε η **συνέχιση** εγγραφής που
 * έμεινε `pending` (κομμένο ανέβασμα, ADR-900 §3.8.3) να περνά από τον **ίδιο** αγωγό, όχι από δεύτερο.
 */
export async function transferAndFinalizeEntityFile(
  target: {
    readonly fileId: string;
    readonly storagePath: string;
    readonly custody: FileCustody;
    readonly onProgress?: (progress: ResumableUploadProgress) => void;
  },
  file: File,
): Promise<void> {
  // 📱 ADR-900 §8 #3 — **resumable**, μέσω του ΕΝΟΣ βοηθού: ήταν σκέτο `uploadBytes` (ένα αίτημα, όλα ή τίποτα),
  //    δηλαδή σε δίκτυο κινητού ένα κόψιμο έριχνε ολόκληρη τη φωτογραφία του φακέλου. Η μικρογραφία μένει
  //    `uploadBytes`: λίγα KB, ένα αίτημα είναι η σωστή μονάδα.
  const storageRef = ref(storage, target.storagePath);
  const downloadUrl = await uploadResumableToUrl(storageRef, file, target.onProgress);
  const thumbnailUrl = await uploadThumbnail(file, target.storagePath);
  // Πριν το `ready`: όποιος δει έτοιμη εγγραφή βίντεο δικαιούται το εξώφυλλό της να κάθεται ήδη δίπλα της.
  await uploadVideoPoster(file, target.storagePath);

  await finalizeFileRecordWithPolicy({
    fileId: target.fileId,
    custody: custodyKindOfScope(target.custody),
    sizeBytes: file.size,
    downloadUrl,
    thumbnailUrl,
  });
}
