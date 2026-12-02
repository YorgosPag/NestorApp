'use client';

/**
 * ADR-957 §3.7 · §3.10 — **η απόδοση 3D γίνεται αρχείο του ΕΡΓΟΥ** — και η κίνηση (βίντεο) και η στατική εικόνα.
 *
 * Ήταν δύο διαφορετικά σκέτα `uploadBytes`, χωρίς `FileRecord`: το βίντεο σε ιδιωτική διαδρομή (`bim_animations/…/renders`),
 * η εικόνα στη διαδρομή του έργου με δεύτερη πηγή αλήθειας (`bim_renders`, που οι κανόνες Firestore **δεν** επέτρεπαν
 * ποτέ ⇒ η «αποθήκευση στο έργο» δεν πέτυχε ούτε μία φορά). Τώρα και τα δύο περνούν από τον **ΕΝΑ** αγωγό αρχείων
 * οντότητας (`uploadEntityFile`: pending → resumable → μικρογραφία/εξώφυλλο → ready), στην **ίδια** θέση με τις καρτέλες
 * «Βίντεο» και «Φωτογραφίες» του έργου (`project-files-tab.tsx`) — πρακτική Autodesk Docs / Drive: τα παραγόμενα του
 * έργου ζουν στον φάκελο του έργου.
 *
 * 🔑 **Ο σκοπός είναι της ΚΑΡΤΕΛΑΣ, όχι δικός μας** (`'video'` · `'photo'`): η καρτέλα φιλτράρει με
 * `buildPurposeFilter(purpose)`, και με δικό μας σκοπό (`'bim-animation-render'` · `'bim-render'`) το αρχείο **δεν θα
 * φαινόταν**. Το «από πού γεννήθηκε» δεν ανήκει στον σκοπό: για την κίνηση το κρατά η δουλειά απόδοσης
 * (`RenderJob.outputAssetId = fileId`)· για την εικόνα θα το κρατά η συνταγή της (ADR-957 §3.10 Φ2).
 */

import { ENTITY_TYPES, FILE_CATEGORIES, FILE_DOMAINS } from '@/config/domain-constants';
import { uploadEntityFile, type EntityFileUploadSpec } from '@/services/filesystem/upload-entity-file';

/**
 * **Πού πάει κάθε είδος απόδοσης** — ΙΔΙΑ ζεύγη με το `PROJECT_MEDIA` της καρτέλας (`project-files-tab.tsx`).
 * Ένας πίνακας, ώστε ένα τρίτο είδος (π.χ. πανόραμα) να είναι μία γραμμή και όχι τρίτο αντίγραφο του spec.
 */
export const PROJECT_RENDER_DESTINATIONS = {
  video: { category: FILE_CATEGORIES.VIDEOS, purpose: 'video' },
  still: { category: FILE_CATEGORIES.PHOTOS, purpose: 'photo' },
} as const;

export type ProjectRenderKind = keyof typeof PROJECT_RENDER_DESTINATIONS;

const VIDEO_MIME = 'video/mp4';

export interface RenderUploader {
  readonly userId: string;
  readonly displayName?: string;
}

/** **Σε ποιο έργο και από ποιον** — ό,τι χρειάζεται μια απόδοση για να γίνει αρχείο, ανεξάρτητα από το είδος της. */
export interface ProjectRenderTarget {
  readonly companyId: string;
  readonly projectId: string;
  readonly uploader: RenderUploader;
}

/** Το spec του αγωγού για ένα είδος απόδοσης. `title` απόν ⇒ ο builder ονομάζει το αρχείο από το όνομά του. */
export function projectRenderFileSpec(
  kind: ProjectRenderKind,
  target: ProjectRenderTarget,
  title?: string,
): EntityFileUploadSpec {
  const destination = PROJECT_RENDER_DESTINATIONS[kind];
  return {
    custody: { companyId: target.companyId },
    projectId: target.projectId,
    entityType: ENTITY_TYPES.PROJECT,
    entityId: target.projectId,
    domain: FILE_DOMAINS.CONSTRUCTION,
    category: destination.category,
    purpose: destination.purpose,
    createdBy: target.uploader.userId,
    uploaderName: target.uploader.displayName,
    ...(title !== undefined ? { customTitle: title } : {}),
  };
}

/** Ανεβάζει μια απόδοση ως `FileRecord` του έργου και επιστρέφει το `fileId`. Πετά σε αποτυχία. */
export async function publishProjectRenderFile(
  kind: ProjectRenderKind,
  target: ProjectRenderTarget,
  file: File,
  title?: string,
): Promise<string> {
  const { fileId } = await uploadEntityFile(projectRenderFileSpec(kind, target, title), file);
  return fileId;
}

// ---------------------------------------------------------------------------
// Κίνηση (βίντεο) — το API της ουράς απόδοσης (ADR-957 §3.7), πάνω στον κοινό πυρήνα.
// ---------------------------------------------------------------------------

export interface PublishRenderInput extends ProjectRenderTarget {
  readonly blob: Blob;
  /** Το όνομα της κίνησης — γίνεται τίτλος του αρχείου και όνομα της λήψης. */
  readonly animationName: string;
}

/** Το spec του αγωγού για την κίνηση — εξάγεται για να ελέγχεται η θέση του αρχείου χωρίς δίκτυο. */
export function renderFileSpec(input: Omit<PublishRenderInput, 'blob'>): EntityFileUploadSpec {
  return projectRenderFileSpec('video', input, input.animationName);
}

/** Ανεβάζει την απόδοση κίνησης ως `FileRecord` του έργου και επιστρέφει το `fileId`. Πετά σε αποτυχία. */
export async function publishRenderAsProjectFile(input: PublishRenderInput): Promise<string> {
  const file = new File([input.blob], `${input.animationName}.mp4`, { type: VIDEO_MIME });
  return publishProjectRenderFile('video', input, file, input.animationName);
}
