/**
 * =============================================================================
 * DXF THUMBNAIL — η μικρογραφία ακολουθεί την ΟΨΗ (ADR-922 §3.15 B0)
 * =============================================================================
 *
 * Ο server ζωγραφίζει ένα σχέδιο με τις ρυθμίσεις όψης του **επιπέδου** του και τις πένες της **εταιρείας**
 * (`plan-view.ts`). Καμία από τις δύο δεν αγγίζει το `files/{id}` ⇒ το `onDxfSceneRevision` δεν ξυπνά ποτέ γι' αυτές.
 * Εδώ ζουν τα δύο ενάυσματα που λείπουν — ακύρωση με **γεγονός**, όχι σάρωση (Google Drive · Autodesk APS).
 *
 * | έναυσμα | τι ακούει | ποια αρχεία |
 * |---|---|---|
 * | `onDxfLevelViewChange` | `dxf_viewer_levels/{id}` | το `sceneFileId` πριν **και** μετά |
 * | `onPenTableChange` | `dxf_viewer_pen_tables/{companyId}` | κάθε DXF της εταιρείας (με επίπεδο ή χωρίς) |
 *
 * 🔑 **Το έναυσμα δεν αποφασίζει — προτείνει.** Ρωτά τη ΜΙΑ κρίση (`isThumbnailCurrentFor`) με την όψη **τώρα** και
 * βάζει εργασία μόνο για ό,τι δεν είναι τρέχον· ο εργάτης ξαναρωτά πριν αποδώσει, και ο πυρήνας ξαναρωτά πριν το
 * ανέβασμα. Τρία φίλτρα, μία κρίση ⇒ ιδεμπότητα χωρίς κανένα αντίγραφο λογικής.
 *
 * 🔐 **Μισθωτής**: το αρχείο ακολουθεί **μόνο** επίπεδο της ίδιας εταιρείας (`record.companyId === companyId`)· η όψη
 * διαβάζεται πάντα με τον μισθωτή της εγγραφής (`readPlanViewSourcesOfFile`).
 *
 * @module functions/storage/dxf-thumbnail-view-triggers
 * @enterprise ADR-922 §3.15 · ADR-873 (runtime)
 */

import * as functions from 'firebase-functions/v1';
import * as admin from 'firebase-admin';

import { COLLECTIONS } from '../config/firestore-collections';
import { REACTIVE_TRIGGER_RUNTIME } from '../config/runtime';
import {
  isThumbnailCurrentFor,
  sceneRevisionOf,
  thumbnailRenderPlanOf,
} from '../generated/services/dxf-raster/dxf-thumbnail-recipe';
import { planViewOf } from '../generated/services/dxf-raster/plan-view';
import {
  readLevelSettingsOfSceneFile,
  readPlanViewSourcesOfFile,
} from '../generated/services/dxf-raster/plan-view-sources';
import { enqueueThumbnailRefresh } from './dxf-thumbnail-refresh';

type StoredData = Record<string, unknown>;

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** Το αποτύπωμα **μόνο** των ρυθμίσεων ενός επιπέδου (οι πένες είναι ίδιες πριν και μετά σε εγγραφή επιπέδου). */
function levelSettingsDigestOf(level: StoredData | null): string | null {
  return level === null ? null : planViewOf({ levelSettings: level.bimRenderSettings ?? null, penOverrides: null }).digest;
}

/**
 * **Ποια αρχεία μπορεί να άλλαξαν όψη;** Καθαρή κρίση πάνω στην εγγραφή επιπέδου — `[]` ⇒ τίποτα.
 * Αλλαγή όψης = ρυθμίσεις κάτοψης (όχι 3D/οθόνης) · αρχείο · εταιρεία · `order` (ποιο επίπεδο κερδίζει όταν δύο
 * δείχνουν το ίδιο αρχείο) · γέννηση/διαγραφή. Αλλαγή ονόματος, ορατότητας 3D, φόντου ⇒ κανένα αρχείο.
 */
export function levelViewChangeFileIds(before: StoredData | null, after: StoredData | null): string[] {
  const changed =
    (before === null) !== (after === null) ||
    stringOrNull(before?.sceneFileId) !== stringOrNull(after?.sceneFileId) ||
    stringOrNull(before?.companyId) !== stringOrNull(after?.companyId) ||
    before?.order !== after?.order ||
    levelSettingsDigestOf(before) !== levelSettingsDigestOf(after);
  if (!changed) return [];
  const ids = [stringOrNull(before?.sceneFileId), stringOrNull(after?.sceneFileId)];
  return [...new Set(ids.filter((id): id is string => id !== null))];
}

/** Αλλαγή πενών που αλλάζει την **επιλυμένη** παλέτα; (θόρυβος — ίδιες τιμές, άκυρα κελιά — δεν ξυπνά τίποτα) */
export function penTableViewChanged(before: StoredData | null, after: StoredData | null): boolean {
  const digestOf = (doc: StoredData | null) => planViewOf({ levelSettings: null, penOverrides: doc?.overrides ?? null }).digest;
  return digestOf(before) !== digestOf(after);
}

/** Αρχείο που έχει μικρογραφία του server να ακυρωθεί: DXF της εταιρείας, όχι στον κάδο, με σκηνή να αποδοθεί. */
export function isViewRefreshCandidate(record: StoredData, companyId: string): boolean {
  return record.ext === 'dxf' && record.isDeleted !== true && record.companyId === companyId
    && thumbnailRenderPlanOf(record) !== null;
}

/** Εγγραφή + όψη τώρα → εργασία **μόνο αν** η μικρογραφία δεν είναι τρέχουσα (η ΜΙΑ κρίση `isThumbnailCurrentFor`). */
async function enqueueIfStale(fileId: string, record: StoredData, viewDigest: string): Promise<boolean> {
  if (isThumbnailCurrentFor(record, viewDigest)) return false;
  await enqueueThumbnailRefresh({ fileId, revision: sceneRevisionOf(record), viewDigest });
  return true;
}

/** Ένα αρχείο από το επίπεδό του: εγγραφή + όψη διαβάζονται **τώρα** (ποτέ από το γεγονός, που μπορεί να πάλιωσε). */
export async function enqueueViewRefreshFor(fileId: string, companyId: string): Promise<boolean> {
  const db = admin.firestore();
  const snap = await db.collection(COLLECTIONS.FILES).doc(fileId).get();
  if (!snap.exists) return false;
  const record = snap.data() as StoredData;
  if (!isViewRefreshCandidate(record, companyId)) return false;
  return enqueueIfStale(fileId, record, planViewOf(await readPlanViewSourcesOfFile(db, fileId, record)).digest);
}

/** Πόσα αρχεία κρίνονται ταυτόχρονα — φραγμένος παραλληλισμός (μόνο αναγνώσεις + enqueue· η απόδοση είναι της ουράς). */
const VIEW_REFRESH_CONCURRENCY = 10;

async function inBatches<T>(items: ReadonlyArray<T>, run: (item: T) => Promise<boolean>): Promise<number> {
  let enqueued = 0;
  for (let i = 0; i < items.length; i += VIEW_REFRESH_CONCURRENCY) {
    const results = await Promise.all(items.slice(i, i + VIEW_REFRESH_CONCURRENCY).map(run));
    enqueued += results.filter(Boolean).length;
  }
  return enqueued;
}

/**
 * Οι πένες αφορούν **κάθε** DXF της εταιρείας — με επίπεδο ή χωρίς (`readPlanViewSources` τις εφαρμόζει πάντα).
 * Ερώτημα `companyId ==` + `ext ==` (το ίδιο με τη μεταφορά μικρογραφιών — μόνο ισότητες, ADR-870 §2)· οι πένες από
 * το γεγονός (`after`), οι ρυθμίσεις του επιπέδου διαβάζονται ανά αρχείο.
 */
async function enqueuePenRefresh(companyId: string, penOverrides: unknown): Promise<{ files: number; enqueued: number }> {
  const db = admin.firestore();
  const files = await db.collection(COLLECTIONS.FILES).where('companyId', '==', companyId).where('ext', '==', 'dxf').get();
  const candidates = files.docs.filter((doc) => isViewRefreshCandidate(doc.data() as StoredData, companyId));
  const enqueued = await inBatches(candidates, async (doc) => {
    const levelSettings = await readLevelSettingsOfSceneFile(db, companyId, doc.id);
    return enqueueIfStale(doc.id, doc.data() as StoredData, planViewOf({ levelSettings, penOverrides }).digest);
  });
  return { files: candidates.length, enqueued };
}

/** 1 — ρυθμίσεις όψης επιπέδου (ή αρχείο/σειρά/ύπαρξη του επιπέδου). */
export const onDxfLevelViewChange = functions
  .runWith({ ...REACTIVE_TRIGGER_RUNTIME, failurePolicy: true })
  .firestore.document(`${COLLECTIONS.DXF_VIEWER_LEVELS}/{levelId}`)
  .onWrite(async (change, context) => {
    const before = change.before.exists ? (change.before.data() as StoredData) : null;
    const after = change.after.exists ? (change.after.data() as StoredData) : null;
    const fileIds = levelViewChangeFileIds(before, after);
    const companyId = stringOrNull(after?.companyId) ?? stringOrNull(before?.companyId);
    if (fileIds.length === 0 || companyId === null) return;
    const enqueued = await inBatches(fileIds, (fileId) => enqueueViewRefreshFor(fileId, companyId));
    functions.logger.info('DXF thumbnail — level view change', { levelId: context.params.levelId, fileIds, enqueued });
  });

/** 2 — πένες εταιρείας: κάθε DXF της εταιρείας. */
export const onPenTableChange = functions
  .runWith({ ...REACTIVE_TRIGGER_RUNTIME, failurePolicy: true })
  .firestore.document(`${COLLECTIONS.DXF_VIEWER_PEN_TABLES}/{companyId}`)
  .onWrite(async (change, context) => {
    const before = change.before.exists ? (change.before.data() as StoredData) : null;
    const after = change.after.exists ? (change.after.data() as StoredData) : null;
    if (!penTableViewChanged(before, after)) return;

    const companyId: string = context.params.companyId;
    const result = await enqueuePenRefresh(companyId, after?.overrides ?? null);
    functions.logger.info('DXF thumbnail — pen table change', { companyId, ...result });
  });
