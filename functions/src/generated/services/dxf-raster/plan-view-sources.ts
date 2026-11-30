// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/services/dxf-raster/plan-view-sources.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:208424f8dbb6025b2ab53b1534b5dc56abfbf9e19ed8ae96a6b3754ef06370d0

/**
 * =============================================================================
 * ΟΙ ΕΙΣΟΔΟΙ ΟΨΗΣ ΑΠΟ ΤΗ ΒΑΣΗ — ο ΕΝΑΣ αναγνώστης, δύο runtimes (ADR-922 §3.15 B0)
 * =============================================================================
 *
 * Next (self-heal · δημοσίευση) και Cloud Functions (εισαγωγή · ουρά ανανέωσης) ρωτούν το ΙΔΙΟ: *«ποιο επίπεδο δείχνει
 * αυτό το αρχείο σκηνής, και ποιες πένες έχει η εταιρεία;»*. Μία συνάρτηση, πάνω σε **δομική** διεπαφή του Admin SDK —
 * οι δύο runtimes περνούν το δικό τους `Firestore`, κανένα αντίγραφο ερωτήματος.
 *
 * 🔐 **Μισθωτής πρώτα**: το επίπεδο ζητείται με `companyId ==` **και** `sceneFileId ==` — επίπεδο άλλης εταιρείας που
 * δείχνει (λάθος ή κακόβουλα) το ίδιο αρχείο **δεν** δίνει ποτέ τις ρυθμίσεις του. Οι πένες είναι `{companyId}`.
 *
 * 🔑 **Πολλά επίπεδα, ένα αρχείο** ⇒ κερδίζει το μικρότερο `order` (ισοπαλία: `id`) — ο ίδιος κανόνας με τον viewer
 * (`useSceneFileLevelId`: «το πρώτο κατά `order`»). Ταξινόμηση **στη μνήμη**: μόνο ισότητες στο ερώτημα ⇒ το Firestore
 * συγχωνεύει τους απλούς δείκτες (ADR-870 §2), κανένας σύνθετος δείκτης δεν χρειάζεται.
 *
 * 🔑 **Αποτυχία ≠ απουσία**: αποτυχία ανάγνωσης ⇒ **πετά** (ο καλών ξαναδοκιμάζει — ποτέ εικόνα με λάθος όψη
 * σφραγισμένη ως τρέχουσα). Απουσία ⇒ `null` ⇒ προεπιλογές, που είναι η σωστή όψη αρχείου χωρίς επίπεδο.
 *
 * ⚠️ Φορητό: προβάλλεται αυτούσιο στα Functions (ADR-874) ⇒ **μόνο** σχετικές εισαγωγές προβεβλημένων modules.
 *
 * @module services/dxf-raster/plan-view-sources
 */

import { COLLECTIONS } from '../../config/firestore-collections';
import type { PlanViewSources } from './plan-view';

type StoredData = Record<string, unknown>;

interface DocumentSnapshotLike {
  readonly id: string;
  readonly exists: boolean;
  data(): StoredData | undefined;
}

interface QuerySnapshotLike {
  readonly docs: ReadonlyArray<DocumentSnapshotLike>;
}

interface QueryLike {
  where(field: string, op: '==', value: string): QueryLike;
  get(): Promise<QuerySnapshotLike>;
}

interface CollectionLike extends QueryLike {
  doc(id: string): { get(): Promise<DocumentSnapshotLike> };
}

/** Το υποσύνολο του Admin `Firestore` που χρειάζεται η ανάγνωση — το ικανοποιούν και τα δύο runtimes. */
export interface PlanViewFirestore {
  collection(name: string): CollectionLike;
}

function orderOf(data: StoredData | undefined): number {
  const order = data?.order;
  return typeof order === 'number' && Number.isFinite(order) ? order : Number.POSITIVE_INFINITY;
}

/** Το επίπεδο που δείχνει το αρχείο — `undefined` ⇒ κανένα (αρχείο που δεν ανήκει σε επίπεδο). */
function firstLevelOf(docs: ReadonlyArray<DocumentSnapshotLike>): DocumentSnapshotLike | undefined {
  return [...docs].sort((a, b) => orderOf(a.data()) - orderOf(b.data()) || a.id.localeCompare(b.id))[0];
}

/** Οι ρυθμίσεις όψης του επιπέδου που δείχνει το αρχείο σκηνής — ωμές· `null` ⇒ κανένα επίπεδο ή καμία ρύθμιση. */
export async function readLevelSettingsOfSceneFile(
  db: PlanViewFirestore,
  companyId: string,
  sceneFileId: string,
): Promise<unknown> {
  const snapshot = await db
    .collection(COLLECTIONS.DXF_VIEWER_LEVELS)
    .where('companyId', '==', companyId)
    .where('sceneFileId', '==', sceneFileId)
    .get();
  return firstLevelOf(snapshot.docs)?.data()?.bimRenderSettings ?? null;
}

/** Οι πένες της εταιρείας — ωμές· `null` ⇒ η εταιρεία δεν άλλαξε ποτέ πένα (ισχύει το `PEN_TABLE_MM`). */
export async function readCompanyPenOverrides(db: PlanViewFirestore, companyId: string): Promise<unknown> {
  const snapshot = await db.collection(COLLECTIONS.DXF_VIEWER_PEN_TABLES).doc(companyId).get();
  return snapshot.exists ? snapshot.data()?.overrides ?? null : null;
}

/**
 * **Οι είσοδοι όψης ενός αρχείου σκηνής.** Οι δύο αναγνώσεις τρέχουν παράλληλα. Χωρίς `companyId` (εγγραφή χωρίς
 * μισθωτή — δεν πρέπει να υπάρχει) ⇒ **ουδέτερη** όψη: καμία ανάγνωση χωρίς φράχτη μισθωτή.
 */
export async function readPlanViewSources(
  db: PlanViewFirestore,
  companyId: string | null,
  sceneFileId: string,
): Promise<PlanViewSources> {
  if (companyId === null || companyId === '') return { levelSettings: null, penOverrides: null };
  const [levelSettings, penOverrides] = await Promise.all([
    readLevelSettingsOfSceneFile(db, companyId, sceneFileId),
    readCompanyPenOverrides(db, companyId),
  ]);
  return { levelSettings, penOverrides };
}

/**
 * Οι είσοδοι όψης της εγγραφής `files/{fileId}` — ο μισθωτής **από την ίδια την εγγραφή** (ποτέ από τον καλούντα),
 * ώστε κανένας προσαρμογέας να μη γράφει δικό του «ποια εταιρεία;».
 */
export function readPlanViewSourcesOfFile(
  db: PlanViewFirestore,
  fileId: string,
  record: { readonly companyId?: unknown },
): Promise<PlanViewSources> {
  const companyId = typeof record.companyId === 'string' ? record.companyId : null;
  return readPlanViewSources(db, companyId, fileId);
}
