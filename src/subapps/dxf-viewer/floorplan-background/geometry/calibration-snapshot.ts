/**
 * ADR-929 §6.23 · §6.24 — η **πλήρης** βαθμονομημένη κατάσταση ενός ορόφου: θέση της εικόνας, βαθμονόμηση (ή καμία) και
 * η κλίμακα του ΑΡΧΕΙΟΥ της. Είναι το «πριν» και το «μετά» της εντολής αναίρεσης (`CalibrationChangeCommand`).
 *
 * 🔑 **Γιατί και η κλίμακα του αρχείου** (ADR-340 §3.13 Β). Η βαθμονόμηση του viewer **δηλώνει** κλίμακα στο αρχείο (η ΜΙΑ
 * αλήθεια). Η αναίρεση μιας **πρώτης** βαθμονόμησης που επέστρεφε μόνο τη θέση θα άφηνε το αρχείο με την κλίμακα της
 * αναιρεμένης πράξης — η συλλογή και η αναγνώριση θα μετρούσαν ακόμη με αυτήν. Το στιγμιότυπο κρατά ολόκληρη την
 * κλίμακα (με την αναθεώρηση): η αναίρεση την επαναφέρει με CAS, ώστε να μη σβήσει ξένη δήλωση που ήρθε στο μεταξύ.
 * 🔑 **Αντίγραφο.** Το `commitCalibration` αλλάζει αισιόδοξα το store· το στιγμιότυπο δεν μοιράζεται αναφορές μαζί του.
 *
 * ΚΑΘΑΡΟ (pure) — μηδέν store/δίκτυο.
 *
 * @module subapps/dxf-viewer/floorplan-background/geometry/calibration-snapshot
 */

import type { FileMeasurementScale } from '@/lib/files/measurement-scale';
import {
  transformsEqual,
  type BackgroundTransform,
  type CalibrationData,
  type FloorplanBackground,
} from '../providers/types';

export interface CalibrationSnapshot {
  readonly floorId: string;
  readonly transform: BackgroundTransform;
  /** `null` ⇒ ο όροφος δεν είναι βαθμονομημένος. */
  readonly calibration: CalibrationData | null;
  /** Η κλίμακα του αρχείου του υποβάθρου· `null` ⇒ καμία. */
  readonly fileScale: FileMeasurementScale | null;
}

type SnapshotSource = Pick<FloorplanBackground, 'transform' | 'calibration'>;

/** Η κατάσταση του υποβάθρου τώρα· `null` μόνο όταν δεν υπάρχει υπόβαθρο. */
export function calibrationSnapshot(
  floorId: string,
  bg: SnapshotSource | null,
  fileScale: FileMeasurementScale | null,
): CalibrationSnapshot | null {
  if (!bg) return null;
  return { floorId, transform: { ...bg.transform }, calibration: bg.calibration ?? null, fileScale };
}

/**
 * Ίδια βαθμονομημένη κατάσταση; Θέση **κατά τιμή** (`transformsEqual`), βαθμονόμηση κατά χρόνο + μέθοδο + μήκος (μία
 * εγγραφή ⇒ ένα `calibratedAt`). Ό,τι γράφει ο server επιπλέον (`calibratedBy`) δεν αλλάζει την ταυτότητα.
 */
export function sameCalibrationState(a: SnapshotSource, b: SnapshotSource): boolean {
  if (!transformsEqual(a.transform, b.transform)) return false;
  // Παλιές εγγραφές μπορεί να μην έχουν καθόλου πεδίο `calibration` (`undefined`): σημαίνει το ίδιο με `null`.
  const ca = a.calibration ?? null;
  const cb = b.calibration ?? null;
  if (ca === null || cb === null) return ca === cb;
  return ca.calibratedAt === cb.calibratedAt && ca.method === cb.method && ca.realDistance === cb.realDistance;
}
