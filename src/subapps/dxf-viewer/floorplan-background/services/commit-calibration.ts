/**
 * ADR-929 Φ5.2γ (ADR-340) — **η μία** πράξη που γράφει βαθμονόμηση υποβάθρου. Τη χρησιμοποιεί ο διάλογος
 * δύο σημείων σήμερα και η κάρτα προτεινόμενης κλίμακας της Φ5.3 αύριο.
 *
 * 🔴 **Γιατί υπάρχει.** Η βαθμονόμηση ζούσε μόνο στη μνήμη: το `applyCalibration` άλλαζε τη θέση (που το
 * autosave έστελνε ως απλό transform) και το `calibration`, που **δεν** αποθηκευόταν. Μετά από ανανέωση η
 * εικόνα είχε σωστό μέγεθος, αλλά «δεν ήταν βαθμονομημένη» ⇒ η έγκριση τοίχων από εικόνα ξανακλείδωνε.
 * Ο client του `PATCH kind:'calibration'` υπήρχε, χωρίς κανέναν καλούντα.
 *
 * Ροή (Google Docs / Figma: αισιόδοξα, μετά βεβαίωση, αλλιώς επαναφορά):
 * 1. Η βαθμονόμηση γίνεται ιδιοκτήτρια της θέσης (`setCalibrationPending`) και εφαρμόζεται αμέσως στο store.
 * 2. Μπαίνει στην **ίδια** ουρά με το autosave ⇒ όταν έρθει η σειρά της, το `oldTransform` είναι ό,τι έχει
 *    ο server (ποτέ μια αισιόδοξη θέση που δεν γράφτηκε). Με αυτό ο server μετακινεί και τα overlays.
 * 3. Επιτυχία ⇒ υιοθετείται η απάντηση του server (με `calibratedBy` και την κλίμακα του ΑΡΧΕΙΟΥ, που γράφτηκε στην
 *    ΙΔΙΑ συναλλαγή — ADR-340 §3.13 Β) ως δεσμευμένη αλήθεια.
 *    `409 CALIBRATION_STALE` (άλλη θέση) ή `409 FILE_SCALE_CONFLICT` (άλλη κλίμακα αρχείου, στην αναίρεση) ⇒ η
 *    κατάσταση άλλαξε αλλού: υιοθετείται του server. Άλλο σφάλμα ⇒ επαναφορά.
 *
 * Ιδεμποτικό: η ίδια βαθμονόμηση δύο φορές γράφει την ίδια κατάσταση· ο `apiClient` στέλνει `Idempotency-Key`
 * (ADR-872), άρα μια αυτόματη επανάληψη δεν ξανατρέχει την αναπροσαρμογή των overlays.
 *
 * @module subapps/dxf-viewer/floorplan-background/services/commit-calibration
 */

import { FILE_SCALE_CONFLICT_CODE } from '@/config/versioning-config';
import { ApiClientError } from '@/lib/api/api-client-types';
import { pageScaleInputOf, pageScaleOf, readFileMeasurementScale } from '@/lib/files/measurement-scale';
import { createModuleLogger } from '@/lib/telemetry';
import { CALIBRATION_STALE_ERROR_CODE, type BackgroundTransform, type CalibrationData, type FloorplanBackground } from '../providers/types';
import { BACKGROUND_SCALE_PAGE } from '../geometry/background-file-scale';
import type { CalibrationSnapshot } from '../geometry/calibration-snapshot';
import {
  getFloorBackground,
  getFloorFileMeasurementScale,
  useFloorplanBackgroundStore,
  type AdoptedPlacement,
} from '../stores/floorplanBackgroundStore';
import { FloorplanBackgroundApiClient } from './floorplan-background-api-client';
import {
  enqueueBackgroundWrite,
  getCommittedBackground,
  setCalibrationPending,
  setCommittedBackground,
  snapshotOf,
} from './background-write-ledger';

const logger = createModuleLogger('commitCalibration');

export type CalibrationCommitStatus = 'saved' | 'conflict' | 'failed';

export interface CalibrationCommitResult {
  readonly status: CalibrationCommitStatus;
  /** >0 ⇒ ο server άφησε overlays με κακή γεωμετρία στη θέση τους (ADR-340). */
  readonly overlaysSkipped: number;
}

/** Η κατάσταση που επαναφέρεται σε αποτυχία: θέση + βαθμονόμηση + κλίμακα αρχείου, όπως ήταν. */
function placementOf(floorId: string, bg: FloorplanBackground): AdoptedPlacement {
  return { transform: { ...bg.transform }, calibration: bg.calibration, fileScale: getFloorFileMeasurementScale(floorId) };
}

/**
 * ADR-340 §3.13 Β — η κλίμακα αρχείου που επαναφέρει η αναίρεση, με CAS στην αναθεώρηση που ο server **έστειλε
 * τελευταία** (δεσμευμένη, όχι αισιόδοξη): αν κάποιος άλλος δήλωσε στο μεταξύ, ο server αρνείται αντί να τη σβήσει.
 */
function fileScaleRestoreOf(expectedRevision: number, next: CalibrationSnapshot) {
  const page = pageScaleOf(next.fileScale, BACKGROUND_SCALE_PAGE);
  return { expectedRevision, restore: page === null ? null : pageScaleInputOf(page) };
}

/**
 * Το αίτημα προς τον server. ADR-929 §6.24: `calibration: null` ⇒ ρητή πρόθεση `uncalibrate` (η αναίρεση μιας πρώτης
 * βαθμονόμησης), με την κλίμακα του αρχείου όπως ήταν πριν· αλλιώς η συνήθης εγγραφή (ο server παράγει την κλίμακα).
 */
function patchPlacement(backgroundId: string, oldTransform: BackgroundTransform, next: CalibrationSnapshot, fileRevision: number) {
  return next.calibration === null
    ? FloorplanBackgroundApiClient.patchUncalibrate(backgroundId, {
      oldTransform, newTransform: next.transform, fileScale: fileScaleRestoreOf(fileRevision, next),
    })
    : FloorplanBackgroundApiClient.patchCalibration(backgroundId, { oldTransform, newTransform: next.transform, calibration: next.calibration });
}

/** Η πραγματική εγγραφή — τρέχει μέσα στην ουρά του ορόφου. */
async function writePlacement(
  backgroundId: string, fallbackOld: BackgroundTransform, next: CalibrationSnapshot, fileRevision: number,
): Promise<CalibrationCommitResult> {
  const { floorId } = next;
  const oldTransform = getCommittedBackground(floorId)?.transform ?? fallbackOld;
  const response = await patchPlacement(backgroundId, oldTransform, next, fileRevision);
  const saved = response.background;
  useFloorplanBackgroundStore.getState()._adoptPlacement(floorId, {
    transform: saved.transform,
    calibration: saved.calibration,
    fileScale: readFileMeasurementScale(response.fileScale),
    updatedAt: saved.updatedAt,
    updatedBy: saved.updatedBy,
  });
  setCommittedBackground(floorId, snapshotOf(saved));
  return { status: 'saved', overlaysSkipped: response.remap.overlaysSkipped };
}

/** Ο server έχει άλλη κατάσταση: την υιοθετούμε (δική του αλήθεια, μαζί με την κλίμακα του αρχείου), όχι τη δική μας παλιά. */
async function adoptServerAfterConflict(floorId: string): Promise<void> {
  const { background, fileRecord } = await FloorplanBackgroundApiClient.getByFloor(floorId);
  if (!background) return;
  useFloorplanBackgroundStore.getState()._adoptPlacement(floorId, {
    transform: { ...background.transform },
    calibration: background.calibration,
    fileScale: readFileMeasurementScale(fileRecord?.measurementScale),
  });
  setCommittedBackground(floorId, snapshotOf(background));
}

function isStale(err: unknown): boolean {
  return err instanceof ApiClientError && err.statusCode === 409
    && (err.errorCode === CALIBRATION_STALE_ERROR_CODE || err.errorCode === FILE_SCALE_CONFLICT_CODE);
}

/** Αισιόδοξα στο store: η βαθμονόμηση κλείνει και τη συνεδρία του διαλόγου· η επιστροφή σε «χωρίς» φέρνει και την κλίμακα αρχείου. */
function applyOptimistically(next: CalibrationSnapshot): void {
  const store = useFloorplanBackgroundStore.getState();
  if (next.calibration !== null) store.applyCalibration(next.floorId, next.transform, next.calibration);
  else store._adoptPlacement(next.floorId, { transform: next.transform, calibration: null, fileScale: next.fileScale });
}

/**
 * ADR-929 §6.24 — **η μία** εγγραφή βαθμονομημένης κατάστασης: νέα βαθμονόμηση **ή** επιστροφή σε «χωρίς» (αναίρεση).
 * Εφαρμόζεται αμέσως (αισιόδοξα)· το αποτέλεσμα λέει αν έμεινε. Τη χρησιμοποιεί η εντολή αναίρεσης
 * (`calibration-command.ts`) για το «πριν» και το «μετά».
 */
export async function commitPlacement(next: CalibrationSnapshot): Promise<CalibrationCommitResult> {
  const { floorId } = next;
  const bg = getFloorBackground(floorId);
  if (!bg) return { status: 'failed', overlaysSkipped: 0 };
  const previous = placementOf(floorId, bg);
  // Η αναθεώρηση που έστειλε ο server — διαβάζεται ΠΡΙΝ την αισιόδοξη εφαρμογή, που αλλάζει το `fileScale` του store.
  const fileRevision = previous.fileScale?.revision ?? 0;
  setCalibrationPending(floorId, true);
  applyOptimistically(next);
  try {
    return await enqueueBackgroundWrite(floorId, () => writePlacement(bg.id, previous.transform, next, fileRevision));
  } catch (err) {
    logger.error('Calibration commit failed', { floorId, backgroundId: bg.id, err });
    if (isStale(err)) {
      await adoptServerAfterConflict(floorId).catch((e: unknown) => logger.error('Re-read after conflict failed', { floorId, e }));
      return { status: 'conflict', overlaysSkipped: 0 };
    }
    useFloorplanBackgroundStore.getState()._adoptPlacement(floorId, previous);
    return { status: 'failed', overlaysSkipped: 0 };
  } finally {
    setCalibrationPending(floorId, false);
  }
}

/**
 * Γράφει μια **νέα** βαθμονόμηση ορόφου (την κλίμακα του αρχείου την παράγει ο server, στην ίδια συναλλαγή). Για
 * εγγραφή που πρέπει να αναιρείται με Ctrl+Z, ο καλών περνά από το `changeCalibration` (`calibration-command.ts`).
 */
export function commitCalibration(
  floorId: string,
  transform: BackgroundTransform,
  calibration: CalibrationData,
): Promise<CalibrationCommitResult> {
  // Η κλίμακα του αρχείου ΔΕΝ στέλνεται για βαθμονόμηση· εδώ μένει ό,τι βλέπουμε ως την απάντηση.
  return commitPlacement({ floorId, transform, calibration, fileScale: getFloorFileMeasurementScale(floorId) });
}
