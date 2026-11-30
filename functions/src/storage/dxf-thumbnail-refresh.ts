/**
 * =============================================================================
 * DXF THUMBNAIL REFRESH — η μικρογραφία ακολουθεί το σχέδιο (ADR-922 §3.12)
 * =============================================================================
 *
 * 🔴 Το ελάττωμα: η μικρογραφία έβγαινε **μόνο** στην εισαγωγή (`.processed.json` → `onDxfProcessedFinalize`). Κάθε
 * επεξεργασία στον viewer γράφει `.scene.json` + νέο `revision` στο `files/{id}` — και κανείς δεν ξαναζωγράφιζε.
 *
 * Πρότυπο: Google Drive (η μικρογραφία ακυρώνεται σε κάθε αλλαγή περιεχομένου και ξαναβγαίνει ασύγχρονα) · Autodesk APS
 * (κάθε παράγωγο ανήκει σε έκδοση). Πέρα από αυτούς: σφραγίδα **ακριβούς έκδοσης** αντί για «κάποια στιγμή», μία απόδοση
 * ανά ριπή αποθηκεύσεων, και **εγγυημένη σύγκλιση** στην τελευταία έκδοση (επαναλήψεις Cloud Tasks + CAS).
 *
 * Δύο μέρη:
 * 1. `onDxfSceneRevision` — Firestore trigger στο `files/{id}`: όταν αλλάζει το `revision` ενός DXF και η μικρογραφία δεν
 *    είναι τρέχουσα ⇒ βάζει στην ουρά `{ fileId, revision }` με καθυστέρηση `DXF_THUMBNAIL_SETTLE_SECONDS`. Το `id` της
 *    εργασίας είναι ντετερμινιστικό ⇒ επανάληψη του trigger δεν γεννά δεύτερη εργασία.
 * 2. `dxfThumbnailRefresh` — η ουρά: αν στο μεταξύ ήρθε νεότερο `revision`, **παραλείπει** (το αναλαμβάνει η εργασία του
 *    νεότερου)· αλλιώς τρέχει το ΕΝΑ σώμα (`renderDxfThumbnail`). Σφάλμα ⇒ πετά ⇒ ο Cloud Tasks ξαναδοκιμάζει.
 *
 * 3. (§3.15) Η ίδια ουρά δέχεται και εργασίες **όψης** (`viewDigest`) από τα `dxf-thumbnail-view-triggers` — αλλαγή
 *    ρυθμίσεων επιπέδου ή πενών εταιρείας. Ο εργάτης κρίνει **όλες** τις εισόδους (`isThumbnailCurrentFor`).
 *
 * ⚠️ Μόνο ο κανονικός κάδος/περιοχή: η σκηνή (`.scene.json`) ζει **πάντα** στον κανονικό κάδο (`cadScene.home`), άρα η
 * απόδοση δεν μεταφέρει bytes ΕΕ εκτός ΕΕ πέρα από όσα ήδη ζουν εκεί (ADR-895 — σημειωμένο στο ADR-922 §3.12).
 *
 * @module functions/storage/dxf-thumbnail-refresh
 * @enterprise ADR-922 §3.12 · ADR-873 (runtime)
 */

import * as functions from 'firebase-functions/v1';
import { onTaskDispatched } from 'firebase-functions/v2/tasks';
import { getFunctions } from 'firebase-admin/functions';
import * as admin from 'firebase-admin';

import { COLLECTIONS } from '../config/firestore-collections';
import { REACTIVE_TRIGGER_RUNTIME } from '../config/runtime';
import {
  DXF_THUMBNAIL_SETTLE_SECONDS,
  isThumbnailCurrent,
  isThumbnailCurrentFor,
  sceneRevisionOf,
} from '../generated/services/dxf-raster/dxf-thumbnail-recipe';
import { planViewOf } from '../generated/services/dxf-raster/plan-view';
import { readPlanViewSourcesOfFile } from '../generated/services/dxf-raster/plan-view-sources';
import { FINALIZE_RUNTIME, gen2Memory } from './finalize-runtime';
import { renderDxfThumbnail } from './dxf-thumbnail-render';

/** Το όνομα της ουράς = το όνομα του export στο `index.ts` (έτσι το βρίσκει το `getFunctions().taskQueue`). */
export const DXF_THUMBNAIL_REFRESH_QUEUE = 'dxfThumbnailRefresh';

/** Το φορτίο μιας εργασίας — μόνο ταυτότητα, έκδοση και αποτύπωμα, ποτέ περιεχόμενο. */
export interface DxfThumbnailRefreshTask {
  readonly fileId: string;
  /** Η έκδοση σκηνής που πρέπει να αποδοθεί· `null` ⇒ σκηνή της εισαγωγής (εργασία όψης σε αρχείο χωρίς αποθήκευση). */
  readonly revision: number | null;
  /** Η όψη που ξύπνησε την εργασία (§3.15)· απούσα ⇒ εργασία αλλαγής περιεχομένου (`revision`). */
  readonly viewDigest?: string;
}

type FileRecordData = Record<string, unknown>;

/**
 * **Χρειάζεται νέα απόδοση αυτή η εγγραφή;** Καθαρή κρίση — η έκδοση που πρέπει να αποδοθεί, ή `null`.
 * Μόνο DXF, όχι στον κάδο, μόνο όταν **άλλαξε** το `revision` (κάθε άλλη εγγραφή στο `files` — CDE, ονόματα,
 * η ίδια η σφραγίδα της μικρογραφίας — δεν ξυπνά τίποτα), και μόνο αν η μικρογραφία δεν είναι ήδη τρέχουσα.
 */
export function thumbnailRefreshDue(before: FileRecordData | null, after: FileRecordData | null): number | null {
  if (!after || after.ext !== 'dxf' || after.isDeleted === true) return null;
  const revision = sceneRevisionOf(after);
  if (revision === null) return null;
  if (before && sceneRevisionOf(before) === revision) return null;
  return isThumbnailCurrent(after) ? null : revision;
}

/**
 * Ντετερμινιστικό `id` εργασίας — επανάληψη του trigger για την ίδια (έκδοση, όψη) ⇒ ίδια εργασία, όχι δεύτερη.
 * Με αποτύπωμα (§3.15): η όψη Α→Β γεννά **ξεχωριστή** εργασία ανά όψη· καθεμία παραλείπεται αν η όψη άλλαξε ξανά.
 */
export function thumbnailRefreshTaskId(task: DxfThumbnailRefreshTask): string {
  const view = task.viewDigest === undefined ? '' : `-v${task.viewDigest}`;
  return `dxfthumb-${task.fileId}-r${task.revision ?? 0}${view}`.replace(/[^A-Za-z0-9_-]/g, '_');
}

function isAlreadyEnqueued(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 'functions/task-already-exists';
}

/** Ο ΕΝΑΣ δρόμος προς την ουρά — καθυστέρηση ησυχίας + ντετερμινιστικό `id` (διπλό έναυσμα ⇒ μία εργασία). */
export async function enqueueThumbnailRefresh(task: DxfThumbnailRefreshTask): Promise<void> {
  try {
    await getFunctions()
      .taskQueue<DxfThumbnailRefreshTask>(DXF_THUMBNAIL_REFRESH_QUEUE)
      .enqueue(task, { scheduleDelaySeconds: DXF_THUMBNAIL_SETTLE_SECONDS, id: thumbnailRefreshTaskId(task) });
  } catch (err) {
    if (isAlreadyEnqueued(err)) return;
    throw err;
  }
}

/** 1 — το έναυσμα: κάθε νέο `revision` DXF ⇒ μία εργασία με καθυστέρηση. */
export const onDxfSceneRevision = functions
  .runWith({ ...REACTIVE_TRIGGER_RUNTIME, failurePolicy: true })
  .firestore.document(`${COLLECTIONS.FILES}/{docId}`)
  .onWrite(async (change, context) => {
    const before = change.before.exists ? (change.before.data() as FileRecordData) : null;
    const after = change.after.exists ? (change.after.data() as FileRecordData) : null;
    const revision = thumbnailRefreshDue(before, after);
    if (revision === null) return;

    await enqueueThumbnailRefresh({ fileId: context.params.docId, revision });
  });

/**
 * Το σώμα της εργασίας — εξαγόμενο για tests. Πετά ⇒ ο Cloud Tasks ξαναδοκιμάζει.
 * Νεότερη έκδοση **ή** νεότερη όψη από αυτή της εργασίας ⇒ παράλειψη (την αναλαμβάνει η δική της εργασία).
 * Η όψη διαβάζεται μόνο όταν συνταγή + περιεχόμενο είναι ήδη τρέχοντα.
 */
export async function runDxfThumbnailRefresh(task: DxfThumbnailRefreshTask): Promise<void> {
  const db = admin.firestore();
  const snap = await db.collection(COLLECTIONS.FILES).doc(task.fileId).get();
  if (!snap.exists) return;
  const record = snap.data() as FileRecordData;
  if (sceneRevisionOf(record) !== task.revision) return;
  if (!isThumbnailCurrent(record)) return renderAndLog(task, record);

  const digest = planViewOf(await readPlanViewSourcesOfFile(db, task.fileId, record)).digest;
  if (task.viewDigest !== undefined && task.viewDigest !== digest) return;
  if (isThumbnailCurrentFor(record, digest)) return;
  return renderAndLog(task, record);
}

async function renderAndLog(task: DxfThumbnailRefreshTask, record: FileRecordData): Promise<void> {
  const outcome = await renderDxfThumbnail({ fileId: task.fileId, record });
  functions.logger.info('DXF thumbnail refresh', { ...task, status: outcome.status });
}

/** Το φορτίο από το δίκτυο → εργασία, ή `null` αν είναι κακοσχηματισμένο (δεν ξαναδοκιμάζεται: δεν θα διορθωθεί). */
export function refreshTaskOf(data: unknown): DxfThumbnailRefreshTask | null {
  if (typeof data !== 'object' || data === null) return null;
  const { fileId, revision, viewDigest } = data as Record<string, unknown>;
  if (typeof fileId !== 'string' || fileId.length === 0) return null;
  if (revision !== null && typeof revision !== 'number') return null;
  if (viewDigest === undefined) return { fileId, revision };
  return typeof viewDigest === 'string' && viewDigest.length > 0 ? { fileId, revision, viewDigest } : null;
}

/** 2 — η ουρά. Ίδιος προϋπολογισμός με το σώμα της εισαγωγής (ίδια δουλειά: ολόκληρη σκηνή στη μνήμη ⇒ concurrency 1). */
export const dxfThumbnailRefresh = onTaskDispatched<DxfThumbnailRefreshTask>(
  {
    retryConfig: { maxAttempts: 5, minBackoffSeconds: 30, maxBackoffSeconds: 600 },
    rateLimits: { maxConcurrentDispatches: 10 },
    timeoutSeconds: FINALIZE_RUNTIME.dxfThumbnail.timeoutSeconds,
    memory: gen2Memory(FINALIZE_RUNTIME.dxfThumbnail),
    concurrency: FINALIZE_RUNTIME.dxfThumbnail.concurrency,
  },
  async (request) => {
    const task = refreshTaskOf(request.data);
    if (task === null) {
      functions.logger.error('DXF thumbnail refresh — malformed task, dropped', { data: request.data });
      return;
    }
    await runDxfThumbnailRefresh(task);
  },
);
