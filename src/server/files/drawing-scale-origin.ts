/**
 * =============================================================================
 * Η ΑΦΕΤΗΡΙΑ ΜΙΑΣ ΑΛΛΑΓΗΣ ΚΛΙΜΑΚΑΣ ΑΠΟ ΤΟΝ VIEWER — βαθμονόμηση ή αναίρεσή της (ADR-340 §3.13 Β · ADR-929 §6.24)
 * =============================================================================
 *
 * Ως τη Φάση 2 η βαθμονόμηση του viewer γραφόταν σε **δύο** βήματα: πρώτα η θέση του υποβάθρου και τα overlays
 * (το παλιό `CalibrationRemapService`, διαγράφηκε στη Φάση 5), μετά η δήλωση στο αρχείο. Ανάμεσα, μια αποτυχία άφηνε υπόβαθρο με μετρικό ισχυρισμό και
 * αρχείο χωρίς την κλίμακά του: η επόμενη ακολουθία θα «διόρθωνε» σιωπηλά τη θέση. Τώρα η αφετηρία (το υπόβαθρο που
 * βαθμονομήθηκε) γράφεται στην **ίδια** συναλλαγή με το αρχείο και τα υπόλοιπα υπόβαθρα (`drawing-scale.server`).
 *
 * Εδώ ζουν: η ανάγνωση + οι έλεγχοι της αφετηρίας (ενοικιαστής · κλείδωμα · CAS θέσης) και η **παραγωγή** της εντολής
 * κλίμακας από τη νέα της κατάσταση — ο πελάτης δεν στέλνει ποτέ αριθμό κλίμακας για βαθμονόμηση, μόνο τη βαθμονόμηση.
 *
 * | αφετηρία | εντολή αρχείου | CAS αρχείου |
 * |---|---|---|
 * | βαθμονόμηση (`calibration` ≠ `null`) | `set` από τα δύο σημεία της | **η τελευταία δήλωση νικά**: η αναθεώρηση διαβάζεται ΜΕΣΑ στη συναλλαγή (ρητή νέα πράξη του ανθρώπου, όπως το «Calibrate» της Bluebeam) |
 * | αναίρεση πρώτης βαθμονόμησης | `set(προηγούμενη)` ή `clear` | η αναθεώρηση που **άφησε η βαθμονόμηση** — αν κάποιος άλλος δήλωσε στο μεταξύ, η αναίρεση αρνείται αντί να σβήσει τη δήλωσή του |
 *
 * 🔒 Σημείο αναφοράς **εκτός σχεδίου** ⇒ καμία εντολή (`null`): η αναφορά δεν είναι μέτρηση του σχεδίου (Bluebeam ·
 *    Procore: δύο σημεία ΠΑΝΩ στο φύλλο) και δεν γράφεται θέση με μετρικό ισχυρισμό χωρίς κλίμακα αρχείου.
 *
 * @module server/files/drawing-scale-origin
 */

import 'server-only';

import type { DocumentReference, Firestore as AdminFirestore, Transaction } from 'firebase-admin/firestore';

import { COLLECTIONS } from '@/config/firestore-collections';
import type { MeasurementScaleCommand, PageScaleInput } from '@/lib/files/measurement-scale';
import {
  BackgroundLockedError,
  CalibrationStaleError,
  txReadOwnedRow,
} from '@/services/floorplan-background/background-ownership';
import {
  BACKGROUND_SCALE_PAGE,
  pageScaleInputOfViewerCalibration,
} from '@/subapps/dxf-viewer/floorplan-background/geometry/background-file-scale';
import {
  transformsEqual,
  type BackgroundTransform,
  type CalibrationData,
} from '@/subapps/dxf-viewer/floorplan-background/providers/types';
import { followingBackgroundRowOf, type FollowingBackgroundRow } from './drawing-scale-follow';

/** Η κλίμακα του αρχείου **πριν** τη βαθμονόμηση που αναιρείται — `page: null` ⇒ δεν είχε. */
export interface OriginRestore {
  readonly expectedRevision: number;
  readonly page: PageScaleInput | null;
}

/** Η αλλαγή θέσης του υποβάθρου από τον viewer: νέα βαθμονόμηση, ή (`calibration: null`) η αναίρεση της πρώτης. */
export type DrawingScaleOrigin = {
  readonly backgroundId: string;
  readonly oldTransform: BackgroundTransform;
  readonly newTransform: BackgroundTransform;
} & (
  | { readonly calibration: CalibrationData }
  | { readonly calibration: null; readonly restore: OriginRestore }
);

export interface OriginRow extends FollowingBackgroundRow {
  readonly fileId: string;
}

export interface ReadOrigin {
  readonly ref: DocumentReference;
  /** `null` ⇒ το έγγραφο δεν έχει όσα χρειάζεται η προβολή (πάροχος · διαστάσεις · αρχείο) — δεν μαντεύουμε. */
  readonly row: OriginRow | null;
}

/**
 * Η αφετηρία όπως τη διαβάζει η συναλλαγή. Πετά τα **ίδια** σφάλματα με τον παλιό δρόμο, ώστε ο route να απαντά όπως
 * πριν: ξένο/ανύπαρκτο ⇒ `BackgroundNotFoundError`, κλειδωμένο ⇒ `BackgroundLockedError`, άλλη θέση ⇒ `409 CALIBRATION_STALE`.
 */
export async function readOrigin(
  db: AdminFirestore, tx: Transaction, companyId: string, origin: DrawingScaleOrigin,
): Promise<ReadOrigin> {
  const id = origin.backgroundId;
  const ref = db.collection(COLLECTIONS.FLOORPLAN_BACKGROUNDS).doc(id);
  const data = await txReadOwnedRow(tx, ref, id, companyId, 'Cross-tenant calibration denied');
  if (data.locked === true) throw new BackgroundLockedError(id);
  if (!transformsEqual(data.transform as BackgroundTransform, origin.oldTransform)) throw new CalibrationStaleError(id);
  const row = followingBackgroundRowOf(id, data);
  const fileId = typeof data.fileId === 'string' && data.fileId.length > 0 ? data.fileId : null;
  return { ref, row: row === null || fileId === null ? null : { ...row, fileId } };
}

/**
 * **Η εντολή κλίμακας αρχείου που ορίζει αυτή η αλλαγή θέσης** — `null` ⇒ η βαθμονόμηση δεν είναι μέτρηση του σχεδίου
 * (σημείο εκτός εικόνας, εκφυλισμένη κλίμακα). `currentRevision` = όπως τη διάβασε η ΙΔΙΑ συναλλαγή.
 */
export function originCommand(row: OriginRow, origin: DrawingScaleOrigin, currentRevision: number): MeasurementScaleCommand | null {
  const page = BACKGROUND_SCALE_PAGE;
  if (origin.calibration === null) {
    const { expectedRevision, page: restored } = origin.restore;
    return restored === null ? { op: 'clear', page, expectedRevision } : { op: 'set', page, expectedRevision, scale: restored };
  }
  const scale = pageScaleInputOfViewerCalibration({ ...row, transform: origin.newTransform, calibration: origin.calibration });
  return scale === null ? null : { op: 'set', page, expectedRevision: currentRevision, scale };
}

/** Τι γράφεται στην αφετηρία: θέση + βαθμονόμηση (ή καμία). `calibratedBy` από την ταυτότητα του αιτήματος, ποτέ του πελάτη. */
export function originUpdate(origin: DrawingScaleOrigin, uid: string, now: number): Record<string, unknown> {
  const calibration = origin.calibration === null ? null : { ...origin.calibration, calibratedBy: uid };
  return { transform: origin.newTransform, calibration, updatedAt: now, updatedBy: uid };
}
