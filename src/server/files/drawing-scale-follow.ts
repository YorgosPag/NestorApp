/**
 * =============================================================================
 * «ΠΟΙΑ ΥΠΟΒΑΘΡΑ ΑΚΟΛΟΥΘΟΥΝ ΤΗΝ ΚΛΙΜΑΚΑ ΤΟΥ ΑΡΧΕΙΟΥ, ΚΑΙ ΠΩΣ;» — καθαρή απόφαση (ADR-340 §3.13 Β)
 * =============================================================================
 *
 * Η κλίμακα ζει **μόνο** στο αρχείο. Κάθε υπόβαθρο ορόφου που δείχνει αυτό το αρχείο και έχει **μετρική τοποθέτηση**
 * (`calibration` ≠ `null`) είναι **προβολή** της: όταν αλλάζει η κλίμακα, ξαναπαράγεται το `scaleX/Y` (σταθερό σημείο
 * αγκύρωσης, ίδια περιστροφή) και τα overlays του μεταφέρονται μαζί (απόφαση Giorgio 2026-11-30).
 *
 * | κατάσταση | απόφαση |
 * |---|---|
 * | υπόβαθρο χωρίς βαθμονόμηση | δεν αγγίζεται — ελεύθερη προσαρμογή, χωρίς μετρικό ισχυρισμό |
 * | άλλη σελίδα από αυτή που αποδίδει | δεν αγγίζεται |
 * | `clear` | κρατά τη θέση του, **χάνει** τον μετρικό ισχυρισμό (`calibration: null`) — αλλιώς θα έλεγε μέτρα χωρίς πηγή |
 * | κλειδωμένο | **μπλοκ ολόκληρης της πράξης** — ποτέ σιωπηλά «οι άλλοι ακολούθησαν, αυτό όχι» |
 * | άλλη αναλογία | **μπλοκ** — η κλίμακα είναι άλλου σχεδίου από αυτό που δείχνει το υπόβαθρο |
 *
 * Καθαρό — καμία βάση. Ο ενορχηστρωτής (`drawing-scale.server`) διαβάζει, ρωτά εδώ, και γράφει σε μία συναλλαγή.
 *
 * @module server/files/drawing-scale-follow
 */

import type { MeasurementScaleCommand, PageMeasurementScale } from '@/lib/files/measurement-scale';
import { BACKGROUND_SCALE_PAGE, derivedMetricTransform } from '@/subapps/dxf-viewer/floorplan-background/geometry/background-file-scale';
import {
  transformsEqual,
  type BackgroundTransform,
  type CalibrationData,
  type NaturalBounds,
  type ProviderId,
} from '@/subapps/dxf-viewer/floorplan-background/providers/types';

/** Το υπόβαθρο όπως το διάβασε η συναλλαγή. */
export interface FollowingBackgroundRow {
  readonly id: string;
  readonly providerId: ProviderId;
  readonly naturalBounds: NaturalBounds;
  readonly transform: BackgroundTransform;
  readonly calibration: CalibrationData | null;
  readonly locked: boolean;
}

/** Μία αλλαγή υποβάθρου: νέα θέση (μεταφέρει overlays) ή απώλεια μετρικού ισχυρισμού (η θέση μένει). */
export type BackgroundFollow =
  | { readonly kind: 'retransform'; readonly id: string; readonly oldTransform: BackgroundTransform; readonly newTransform: BackgroundTransform }
  | { readonly kind: 'uncalibrate'; readonly id: string };

export type FollowPlan =
  | { readonly kind: 'follow'; readonly follows: readonly BackgroundFollow[] }
  | { readonly kind: 'blocked'; readonly reason: 'background-locked' | 'background-mismatch'; readonly backgroundIds: readonly string[] };

/** Σχετική ανοχή: το στρογγύλεμα της επαναπαραγωγής, ποτέ πραγματική αλλαγή κλίμακας (10⁻⁹ ≈ 1 nm σε 1 km). */
const PROJECTION_EPSILON = 1e-9;

const near = (a: number, b: number): boolean => Math.abs(a - b) <= PROJECTION_EPSILON * Math.max(1, Math.abs(a), Math.abs(b));

/**
 * Ίδια προβολή; — το `transformsEqual` είναι **ακριβές** επίτηδες (είναι το CAS του viewer)· εδώ ρωτάμε άλλο πράγμα: «θα
 * άλλαζε κάτι;». Χωρίς ανοχή, η ίδια κλίμακα θα ξανάγραφε θέση και overlays για διαφορά 10⁻¹⁵ (όχι ιδεμποτικό).
 */
function sameProjection(a: BackgroundTransform, b: BackgroundTransform): boolean {
  return transformsEqual(a, b) || (near(a.translateX, b.translateX) && near(a.translateY, b.translateY)
    && near(a.scaleX, b.scaleX) && near(a.scaleY, b.scaleY) && a.rotation === b.rotation);
}

function followOf(row: FollowingBackgroundRow, page: PageMeasurementScale | null): BackgroundFollow | 'mismatch' | null {
  if (page === null) return { kind: 'uncalibrate', id: row.id };
  const next = derivedMetricTransform(row, page);
  if (next === null) return 'mismatch';
  return sameProjection(next, row.transform) ? null : { kind: 'retransform', id: row.id, oldTransform: row.transform, newTransform: next };
}

/**
 * **Το σχέδιο της ακολουθίας** — `page` = η κλίμακα της σελίδας **μετά** την πράξη (`null` ⇒ καθαρίστηκε).
 * Ιδεμποτικό: ίδια κλίμακα με αυτή που ήδη προβάλλεται ⇒ καμία αλλαγή.
 */
export function planBackgroundFollow(
  rows: readonly FollowingBackgroundRow[],
  command: Pick<MeasurementScaleCommand, 'page'>,
  page: PageMeasurementScale | null,
): FollowPlan {
  if (command.page !== BACKGROUND_SCALE_PAGE) return { kind: 'follow', follows: [] };
  const follows: BackgroundFollow[] = [];
  const locked: string[] = [];
  const mismatched: string[] = [];
  for (const row of rows) {
    if (row.calibration === null) continue;
    const follow = followOf(row, page);
    if (follow === null) continue;
    if (follow === 'mismatch') mismatched.push(row.id);
    else if (row.locked) locked.push(row.id);
    else follows.push(follow);
  }
  if (locked.length > 0) return { kind: 'blocked', reason: 'background-locked', backgroundIds: locked };
  if (mismatched.length > 0) return { kind: 'blocked', reason: 'background-mismatch', backgroundIds: mismatched };
  return { kind: 'follow', follows };
}

/** Το υπόβαθρο από το ωμό έγγραφο — `null` όταν λείπει κάτι που χρειάζεται η προβολή (το αφήνουμε, δεν μαντεύουμε). */
export function followingBackgroundRowOf(id: string, data: Readonly<Record<string, unknown>>): FollowingBackgroundRow | null {
  const { providerId, naturalBounds, transform, calibration } = data;
  if (providerId !== 'pdf-page' && providerId !== 'image') return null;
  if (typeof naturalBounds !== 'object' || naturalBounds === null || typeof transform !== 'object' || transform === null) return null;
  return {
    id,
    providerId,
    naturalBounds: naturalBounds as NaturalBounds,
    transform: transform as BackgroundTransform,
    calibration: (calibration ?? null) as CalibrationData | null,
    locked: data.locked === true,
  };
}
