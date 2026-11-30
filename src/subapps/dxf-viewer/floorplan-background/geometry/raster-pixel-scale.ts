/**
 * SSoT — «πόσα μέτρα του πραγματικού κόσμου είναι ένα pixel αυτής της εικόνας υποβάθρου;» (ADR-929 Δ3/Δ4 · ADR-340 §3.13 Β)
 *
 * 🔑 **ΜΙΑ αλήθεια για την κλίμακα: το ΑΡΧΕΙΟ** (`FileRecord.measurementScale`, ο ΕΝΑΣ γραφέας `drawing-scale.server`).
 * Η απάντηση έχει δύο προβολές της, με αυτή τη σειρά:
 *
 * | πηγή | πότε | γιατί πρώτη |
 * |---|---|---|
 * | `viewer-two-point-calibration` — `calibration` + `transform.scaleX/Y` | το υπόβαθρο έχει **μετρική τοποθέτηση** | είναι αυτή που **τοποθετεί** την εικόνα στη σκηνή, άρα ό,τι δείχνει η οθόνη συμφωνεί μαζί της· ο ενορχηστρωτής την παράγει από την κλίμακα του αρχείου (`derivedMetricTransform`), άρα δεν είναι δεύτερη δήλωση |
 * | `file-scale` — η κλίμακα της σελίδας του αρχείου ÷ `naturalBounds` | ελεύθερη τοποθέτηση, αλλά το αρχείο έχει κλίμακα (π.χ. από τη συλλογή) | — |
 *
 * Τίποτα από τα δύο ⇒ `null`, ποτέ υπόθεση «1 px = 1 mm».
 *
 * ✅ **Το παλιό όριο [Α] (PDF) έκλεισε.** Η κλίμακα του αρχείου είναι «μέτρα ανά ΠΛΑΤΟΣ της πηγής», ανεξάρτητη από
 * pixel και DPI, και ο χώρος pixel του υποβάθρου είναι ολόκληρη η πηγή (ο `PdfPageProvider` αποδίδει όλη τη σελίδα 1,
 * ο `ImageProvider` όλη την εικόνα). Άλλη αναλογία ⇒ άλλο σχέδιο ⇒ `null` (`pixelScaleOfFileScale` → `sameSourceAspect`),
 * ποτέ σιωπηλή εφαρμογή. Η μέτρηση πάνω στα πραγματικά δεδομένα γίνεται στο script μετάβασης (Φάση 4).
 *
 * @module subapps/dxf-viewer/floorplan-background/geometry/raster-pixel-scale
 * @see ./background-file-scale.ts — η βαθμονόμηση του viewer ως δήλωση του αρχείου · η παραγόμενη τοποθέτηση
 * @see ./raster-scene-mapping.ts — η απεικόνιση px → σκηνή (γεωμετρία, απαντά πάντα)
 * @see docs/centralized-systems/reference/adrs/ADR-929-raster-plan-recognition.md — Δ4
 */

import { rasterToSceneAffine } from './raster-scene-mapping';
import { sceneUnitsToMeters } from '../../utils/scene-units';
import { sameSourceAspect, type MeasurementScaleSpace, type PageMeasurementScale } from '@/lib/files/measurement-scale';
import type { CalibrationData, FloorplanBackground, ProviderId } from '../providers/types';

/**
 * Μέτρα ανά μονάδα σκηνής για μια βαθμονόμηση. ADR-929 Φ5.2 (§6.1 #1): εδώ ήταν σταθερά `0.001` — η
 * υπόθεση «σκηνή σε mm» — και σε σκηνή σε μέτρα η κλίμακα έβγαινε 1000× λάθος. Οι εγγραφές από τη Φ5.2
 * κρατούν τις μονάδες τους· οι παλιότερες υπολογίστηκαν με την υπόθεση mm, άρα απουσία = `'mm'`.
 */
function metresPerCalibratedSceneUnit(calibration: CalibrationData): number {
  return sceneUnitsToMeters(calibration.sceneUnits ?? 'mm');
}

/** Από πού ήρθε η κλίμακα: χρειάζεται για τη βεβαιότητα και για τον έλεγχο συνέπειας (Δ4). */
export type RasterPixelScaleSource = 'viewer-two-point-calibration' | 'file-scale';

export interface RasterPixelScale {
  /** Μέτρα ανά pixel κατά μήκος του άξονα X της **εικόνας**. */
  readonly metresPerPixelX: number;
  /** Μέτρα ανά pixel κατά μήκος του άξονα Y της **εικόνας**. */
  readonly metresPerPixelY: number;
  readonly source: RasterPixelScaleSource;
}

export type RasterScaleInput = Pick<FloorplanBackground, 'transform' | 'naturalBounds' | 'calibration' | 'providerId'>;

/** Η κλίμακα της σελίδας του αρχείου που χρειάζεται η προβολή (`null` ⇒ το αρχείο δεν έχει). */
export type RasterFileScale = Pick<PageMeasurementScale, 'space' | 'metresPerSourceWidth' | 'sourceAspect' | 'yRatio'> | null;

const isPositiveFinite = (n: number): boolean => Number.isFinite(n) && n > 0;

/**
 * Το μήκος των διανυσμάτων-στηλών του πίνακα px → σκηνή είναι το μέγεθος ενός pixel σε μονάδες σκηνής,
 * ανεξάρτητα από την περιστροφή και την αναστροφή του άξονα Y.
 */
export function fromViewerCalibration(bg: RasterScaleInput): RasterPixelScale | null {
  if (!bg.calibration) return null;
  const m = rasterToSceneAffine(bg);
  const metresPerUnit = metresPerCalibratedSceneUnit(bg.calibration);
  const x = Math.hypot(m.a, m.b) * metresPerUnit;
  const y = Math.hypot(m.c, m.d) * metresPerUnit;
  if (!isPositiveFinite(x) || !isPositiveFinite(y)) return null;
  return { metresPerPixelX: x, metresPerPixelY: y, source: 'viewer-two-point-calibration' };
}

/** Ο χώρος στον οποίο δηλώνεται η κλίμακα του αρχείου ενός υποβάθρου. */
export const scaleSpaceOfProvider = (providerId: ProviderId): MeasurementScaleSpace =>
  providerId === 'pdf-page' ? 'pdf-page' : 'image';

/**
 * **Μέτρα ανά pixel του υποβάθρου** κατά την κλίμακα του αρχείου — `null` όταν η δήλωση είναι άλλου χώρου ή άλλης
 * αναλογίας (άλλο σχέδιο). Ο χώρος pixel του υποβάθρου = ολόκληρη η πηγή, άρα `μέτρα/pixel = metresPerSourceWidth / πλάτος`
 * χωρίς DPI.
 */
export function pixelScaleOfFileScale(
  page: NonNullable<RasterFileScale>,
  bg: Pick<RasterScaleInput, 'providerId' | 'naturalBounds'>,
): Pick<RasterPixelScale, 'metresPerPixelX' | 'metresPerPixelY'> | null {
  const { width, height } = bg.naturalBounds;
  if (page.space !== scaleSpaceOfProvider(bg.providerId)) return null;
  if (!sameSourceAspect(page.sourceAspect, width > 0 && height > 0 ? width / height : null)) return null;
  const x = page.metresPerSourceWidth / width;
  const y = x * (page.yRatio ?? 1);
  return isPositiveFinite(x) && isPositiveFinite(y) ? { metresPerPixelX: x, metresPerPixelY: y } : null;
}

/**
 * **Η μία απάντηση**, με την πηγή της· `null` όταν καμία πηγή δεν είναι γνωστή. Το `fileScale` είναι **υποχρεωτικό**
 * όρισμα επίτηδες: κάθε καλών πρέπει να ρωτήσει την αλήθεια του αρχείου (`getFloorFileScale`), όχι να την ξεχάσει.
 */
export function resolveRasterPixelScale(bg: RasterScaleInput, fileScale: RasterFileScale): RasterPixelScale | null {
  const viewer = fromViewerCalibration(bg);
  if (viewer !== null) return viewer;
  const file = fileScale === null ? null : pixelScaleOfFileScale(fileScale, bg);
  return file === null ? null : { ...file, source: 'file-scale' };
}
