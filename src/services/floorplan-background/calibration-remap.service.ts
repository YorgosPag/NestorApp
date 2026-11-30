/**
 * =============================================================================
 * 🏢 ENTERPRISE: Calibration Remap Service (Q10)
 * =============================================================================
 *
 * Recomputes polygon vertex coordinates so they preserve their real-world
 * position when the background transform changes (e.g. user calibrates a
 * 2-point reference distance).
 *
 *   vertex_new = inverse(T_new) ∘ T_old(vertex_old)
 *
 * Polygons are stored in pixel-space of the background's natural raster
 * (Y-UP CAD). This service operates on `floorplan_overlays` only — DXF
 * polygons are coordinates in DXF world space and are not affected by
 * raster background calibration.
 *
 * Atomicity: when overlay count ≤ 499, the calibration write + all polygon
 * updates ship in a single Firestore batch (atomic). Above that the polygons
 * ship first in chunks; the calibration write runs last. The window between
 * polygon writes and the final calibration write is sub-second under normal
 * load — readers seeing intermediate state still get correct real-world
 * positions because the math is reversible.
 *
 * @module services/floorplan-background/calibration-remap.service
 * @enterprise ADR-340 Phase 7 — Q10
 */

import 'server-only';

import { getAdminFirestore, type Firestore } from '@/lib/firebaseAdmin';
import { COLLECTIONS } from '@/config/firestore-collections';
import { createModuleLogger } from '@/lib/telemetry';
import { getErrorMessage } from '@/lib/error-utils';
import {
  transformsEqual,
  type BackgroundTransform,
  type CalibrationData,
} from '@/subapps/dxf-viewer/floorplan-background/providers/types';
import { BackgroundLockedError, CalibrationStaleError, txReadOwnedRow } from './background-ownership';
// ADR-929 Φ0 — η μαθηματική της μεταφοράς (T·R·S του SSoT) ζει στο `overlay-geometry-remap` (N.7.1).
import {
  ATOMIC_LIMIT,
  applyInverseTransform,
  applyTransform,
  queueGeometryRemap,
  remapGeometry,
  remapPolygon,
  remapVertex,
  type OverlayDoc,
} from './overlay-geometry-remap';

const logger = createModuleLogger('CalibrationRemapService');

// ============================================================================
// TYPES
// ============================================================================

interface RemapBase {
  companyId: string;
  backgroundId: string;
  /** Pre-calibration transform (current value in store / Firestore). */
  oldTransform: BackgroundTransform;
  /** Post-calibration transform (the new partial merged on top). */
  newTransform: BackgroundTransform;
  /** User performing calibration — recorded as updatedBy on background. */
  updatedBy: string;
}

/**
 * Ο στόχος της εγγραφής: νέα βαθμονόμηση, **ή** (ADR-929 §6.24) επιστροφή σε «χωρίς βαθμονόμηση» — η αναίρεση της πρώτης
 * βαθμονόμησης. ADR-340 §3.13 Β: η υπηρεσία **δεν** γράφει πια κλίμακα — η μετρική κλίμακα ζει μόνο στο αρχείο
 * (`server/files/drawing-scale.server`)· εδώ ζουν μόνο η θέση, η βαθμονόμηση και τα overlays.
 */
export type RemapInput = RemapBase & { calibration: CalibrationData | null };

export interface RemapResult {
  /** Overlays whose geometry was actually rewritten. Excludes skipped docs. */
  overlaysRemapped: number;
  /**
   * Overlays matched by the query but skipped because their `geometry` was
   * missing or malformed. Non-zero means data the calibration did NOT move —
   * those polygons now sit at the wrong real-world position.
   */
  overlaysSkipped: number;
  atomicWithBackground: boolean;
}

// ============================================================================
// HELPERS
// ============================================================================

function getDb(): Firestore {
  return getAdminFirestore();
}

function backgroundRef(id: string) {
  return getDb().collection(COLLECTIONS.FLOORPLAN_BACKGROUNDS).doc(id);
}

// ============================================================================
// SERVICE
// ============================================================================

/** Το background όπως το διαβάζει η συναλλαγή — μόνο ό,τι χρειάζεται ο έλεγχος και η κλίμακα. */
interface BackgroundRow {
  readonly transform: BackgroundTransform;
  readonly locked?: boolean;
}

/**
 * ADR-929 Φ5.2γ — έλεγχος σύγκρουσης: η βαθμονόμηση μετακινεί τα overlays από το `oldTransform` στο νέο.
 * Αν ο server έχει άλλη θέση (άλλη καρτέλα / άλλος χρήστης), η αναπροσαρμογή θα ήταν σιωπηλά λάθος.
 */
function assertCalibratable(row: BackgroundRow, input: RemapInput): void {
  if (row.locked) throw new BackgroundLockedError(input.backgroundId);
  if (!transformsEqual(row.transform, input.oldTransform)) throw new CalibrationStaleError(input.backgroundId);
}

/**
 * Τι γράφεται στο background: θέση + βαθμονόμηση (ή κενή, §6.24). **Καμία κλίμακα** (ADR-340 §3.13 Β): την ορίζει το
 * αρχείο, και ο καλών τη δηλώνει εκεί (`declareScaleFromViewerCalibration`).
 */
function backgroundUpdate(input: RemapInput, now: number): Record<string, unknown> {
  // `calibratedBy` από την ταυτότητα του αιτήματος — ποτέ ό,τι έστειλε ο πελάτης.
  const calibration = input.calibration === null ? null : { ...input.calibration, calibratedBy: input.updatedBy };
  return { transform: input.newTransform, calibration, updatedAt: now, updatedBy: input.updatedBy };
}

type AtomicOutcome =
  | { readonly atomic: true; readonly matched: number; readonly remapped: number }
  | { readonly atomic: false; readonly overlays: readonly OverlayDoc[] };

/** Ανάγνωση + έλεγχος + (αν χωρά) εγγραφή, όλα σε **μία** συναλλαγή. */
async function runAtomic(input: RemapInput): Promise<AtomicOutcome> {
  const db = getDb();
  const ref = backgroundRef(input.backgroundId);
  const query = db
    .collection(COLLECTIONS.FLOORPLAN_OVERLAYS)
    .where('companyId', '==', input.companyId)
    .where('backgroundId', '==', input.backgroundId);
  return db.runTransaction(async (tx): Promise<AtomicOutcome> => {
    const row = (await txReadOwnedRow(tx, ref, input.backgroundId, input.companyId, 'Cross-tenant calibration denied')) as BackgroundRow;
    assertCalibratable(row, input);
    const overlays = (await tx.get(query)).docs;
    if (overlays.length > ATOMIC_LIMIT) return { atomic: false, overlays };
    const now = Date.now();
    const remapped = queueGeometryRemap(tx, overlays, input.oldTransform, input.newTransform, now);
    tx.update(ref, backgroundUpdate(input, now));
    return { atomic: true, matched: overlays.length, remapped };
  });
}

/**
 * Πάνω από 499 overlays δεν χωρούν σε μία συναλλαγή: τμήματα, και το background **τελευταίο**. Ο έλεγχος
 * σύγκρουσης έχει ήδη γίνει στη συναλλαγή· ⚠️ δηλωμένο όριο: εδώ δεν είναι ατομικό (ήταν και πριν).
 */
async function runChunked(input: RemapInput, overlays: readonly OverlayDoc[]): Promise<number> {
  const db = getDb();
  const now = Date.now();
  let remapped = 0;
  for (let i = 0; i < overlays.length; i += ATOMIC_LIMIT) {
    const batch = db.batch();
    remapped += queueGeometryRemap(batch, overlays.slice(i, i + ATOMIC_LIMIT), input.oldTransform, input.newTransform, now);
    await batch.commit();
  }
  await backgroundRef(input.backgroundId).update(backgroundUpdate(input, now));
  return remapped;
}

function reportRemap(input: RemapInput, result: RemapResult, matched: number): void {
  if (result.overlaysSkipped > 0) {
    logger.warn('Calibration remap skipped overlays with malformed geometry', {
      companyId: input.companyId,
      backgroundId: input.backgroundId,
      skipped: result.overlaysSkipped,
      matched,
    });
  }
  logger.info('Calibration remap complete', { companyId: input.companyId, backgroundId: input.backgroundId, ...result });
}

export class CalibrationRemapService {
  /**
   * Atomically check the stored placement (ADR-929 Φ5.2γ: `409 CALIBRATION_STALE` on mismatch), remap all
   * overlays and persist the new transform + calibration on the background (no scale — ADR-340 §3.13 Β).
   */
  static async applyCalibration(input: RemapInput): Promise<RemapResult> {
    try {
      const outcome = await runAtomic(input);
      const matched = outcome.atomic ? outcome.matched : outcome.overlays.length;
      const remapped = outcome.atomic ? outcome.remapped : await runChunked(input, outcome.overlays);
      const result: RemapResult = {
        overlaysRemapped: remapped,
        overlaysSkipped: matched - remapped,
        atomicWithBackground: outcome.atomic,
      };
      reportRemap(input, result, matched);
      return result;
    } catch (err) {
      logger.error('Calibration remap failed', { backgroundId: input.backgroundId, error: getErrorMessage(err) });
      throw err;
    }
  }
}

// Exposed for unit tests.
export const __test__ = {
  applyTransform,
  applyInverseTransform,
  remapVertex,
  remapPolygon,
  remapGeometry,
};
