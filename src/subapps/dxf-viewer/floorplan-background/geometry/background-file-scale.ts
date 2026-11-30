/**
 * SSoT — **η κλίμακα του ΑΡΧΕΙΟΥ, προβαλλόμενη σε ένα υπόβαθρο ορόφου** (ADR-340 §3.13 Β · ADR-929 Δ4).
 *
 * 🔑 **ΜΙΑ αλήθεια, δύο έννοιες** (Revit: το συνδεδεμένο PDF/εικόνα έχει κλίμακα· η ΘΕΣΗ του στην όψη είναι άλλο πράγμα):
 *
 * | έννοια | πού ζει | ποιος την κατέχει |
 * |---|---|---|
 * | (α) **μετρική κλίμακα** «1 m = τόσο της σελίδας» | `FileRecord.measurementScale.pages[n]` | ο ΕΝΑΣ γραφέας κλίμακας αρχείου |
 * | (β) **τοποθέτηση** στη σκηνή του ορόφου | `floorplan_backgrounds.transform` | ο χρήστης: μετατόπιση + περιστροφή |
 *
 * Για υπόβαθρο **με βαθμονόμηση** (`calibration` ≠ `null`, που κρατά και τις μονάδες της σκηνής) το `scaleX/Y` της (β)
 * **παράγεται** από την (α) — δεν είναι δεύτερη δήλωση. Χωρίς βαθμονόμηση η (β) είναι ελεύθερη προσαρμογή, χωρίς
 * μετρικό ισχυρισμό. Ένα πεδίο «placement» θα ήταν δεύτερη πηγή του ίδιου γεγονότος· δεν υπάρχει, επίτηδες.
 *
 * 🔑 **Ο χώρος pixel του υποβάθρου = ολόκληρη η πηγή.** Ο `PdfPageProvider` αποδίδει ολόκληρη τη σελίδα 1 (πλέγμα ×2) και
 * ο `ImageProvider` ολόκληρη την εικόνα, άρα `naturalBounds.width` pixel = ολόκληρο το πλάτος της πηγής, και
 * `μέτρα/pixel = metresPerSourceWidth / naturalBounds.width` **χωρίς** DPI. Η αναλογία ελέγχεται (`sameSourceAspect`):
 * άλλη αναλογία ⇒ άλλο σχέδιο ⇒ `null`, ποτέ σιωπηλή εφαρμογή.
 *
 * ΚΑΘΑΡΟ (pure) — μηδέν store/δίκτυο. Το ρωτούν ο ενορχηστρωτής του server, ο viewer και η μετάβαση δεδομένων.
 *
 * @module subapps/dxf-viewer/floorplan-background/geometry/background-file-scale
 * @see ../../../../lib/files/measurement-scale.ts — το σχήμα και ο reducer της (α)
 */

import {
  MEASUREMENT_SCALE_DEFAULT_PAGE,
  SCALE_Y_RATIO_BOUNDS,
  type PageMeasurementScale,
  type PageScaleInput,
} from '@/lib/files/measurement-scale';
import { applyAffine } from '@/lib/geometry/affine-2x3';
import { sceneUnitsToMeters } from '../../utils/scene-units';
import type { BackgroundTransform, CalibrationData, CalibrationUnit, FloorplanBackground } from '../providers/types';
import { rasterToSceneAffine } from './raster-scene-mapping';
import { fromViewerCalibration, pixelScaleOfFileScale, scaleSpaceOfProvider, type RasterPixelScale } from './raster-pixel-scale';

/** Η σελίδα που αποδίδει το υπόβαθρο — σήμερα πάντα η 1 (`PdfPageProvider`). */
export const BACKGROUND_SCALE_PAGE = MEASUREMENT_SCALE_DEFAULT_PAGE;

/** Κάτω από τόση απόκλιση το Y θεωρείται ίδιο με το X (στρογγύλεμα, όχι τέντωμα σαρωτή). */
const UNIFORM_EPSILON = 1e-6;

type BackgroundScaleSubject = Pick<FloorplanBackground, 'providerId' | 'naturalBounds' | 'transform' | 'calibration'>;

const isPositiveFinite = (n: number): boolean => Number.isFinite(n) && n > 0;

const aspectOf = (bg: Pick<BackgroundScaleSubject, 'naturalBounds'>): number | null =>
  bg.naturalBounds.width > 0 && bg.naturalBounds.height > 0 ? bg.naturalBounds.width / bg.naturalBounds.height : null;

/** Μονάδα του viewer (περιλαμβάνει ft/in) → απόσταση στο λεξιλόγιο του αρχείου (mm/cm/m). */
function toFileDistance(distance: number, unit: CalibrationUnit): { distance: number; unit: 'mm' | 'cm' | 'm' } {
  if (unit === 'mm' || unit === 'cm' || unit === 'm') return { distance, unit };
  return { distance: distance * sceneUnitsToMeters(unit), unit: 'm' };
}

const fraction = (value: number, span: number): number | null => {
  const f = value / span;
  return Number.isFinite(f) && f >= 0 && f <= 1 ? f : null;
};

/** Η πρώτη αναφορά του viewer ως απόδειξη «δύο σημεία» σε κλάσματα πηγής — `null` όταν ένα άκρο βγαίνει εκτός εικόνας. */
function twoPointEvidenceOf(bg: BackgroundScaleSubject, calibration: CalibrationData): PageScaleInput['evidence'] | null {
  const { width, height } = bg.naturalBounds;
  const [ax, ay, bx, by] = [
    fraction(calibration.pointA.x, width), fraction(calibration.pointA.y, height),
    fraction(calibration.pointB.x, width), fraction(calibration.pointB.y, height),
  ];
  if (ax === null || ay === null || bx === null || by === null || !isPositiveFinite(calibration.realDistance)) return null;
  return { kind: 'two-point', a: { x: ax, y: ay }, b: { x: bx, y: by }, ...toFileDistance(calibration.realDistance, calibration.unit) };
}

function yRatioOf(scale: Pick<RasterPixelScale, 'metresPerPixelX' | 'metresPerPixelY'>): number | undefined {
  const ratio = scale.metresPerPixelY / scale.metresPerPixelX;
  if (Math.abs(ratio - 1) <= UNIFORM_EPSILON) return undefined;
  return ratio >= SCALE_Y_RATIO_BOUNDS.min && ratio <= SCALE_Y_RATIO_BOUNDS.max ? ratio : undefined;
}

/**
 * **Η βαθμονόμηση του viewer ως δήλωση κλίμακας του αρχείου** — ό,τι στέλνει ο viewer στον ΕΝΑ γραφέα αντί να γράψει
 * δικό του αριθμό. `null` όταν η βαθμονόμηση δεν δίνει θετική κλίμακα ή η απόδειξη δεν μπαίνει στην πηγή.
 */
export function pageScaleInputOfViewerCalibration(bg: BackgroundScaleSubject): PageScaleInput | null {
  if (bg.calibration === null) return null;
  const scale = fromViewerCalibration(bg);
  const aspect = aspectOf(bg);
  const evidence = twoPointEvidenceOf(bg, bg.calibration);
  if (scale === null || aspect === null || evidence === null) return null;
  const yRatio = yRatioOf(scale);
  return {
    space: scaleSpaceOfProvider(bg.providerId),
    metresPerSourceWidth: scale.metresPerPixelX * bg.naturalBounds.width,
    sourceAspect: aspect,
    ...(yRatio === undefined ? {} : { yRatio }),
    evidence,
  };
}

const signOf = (n: number): number => (n < 0 ? -1 : 1);

/**
 * **Η παραγόμενη τοποθέτηση** ενός βαθμονομημένου υποβάθρου για μια κλίμακα αρχείου. Μένουν ίδια η περιστροφή, η
 * αναστροφή και το **σημείο αγκύρωσης** (το `pointA` της βαθμονόμησης μένει στο ίδιο σημείο του κόσμου — εκεί που ο
 * άνθρωπος το έδειξε)· αλλάζει μόνο το `scaleX/Y`. `null` ⇒ δεν υπάρχει μετρικός ισχυρισμός ή η κλίμακα δεν ταιριάζει.
 */
export function derivedMetricTransform(
  bg: BackgroundScaleSubject,
  page: Pick<PageMeasurementScale, 'space' | 'metresPerSourceWidth' | 'sourceAspect' | 'yRatio'>,
): BackgroundTransform | null {
  if (bg.calibration === null) return null;
  const pixel = pixelScaleOfFileScale(page, bg);
  if (pixel === null) return null;
  const metresPerSceneUnit = sceneUnitsToMeters(bg.calibration.sceneUnits ?? 'mm');
  const scaled: BackgroundTransform = {
    ...bg.transform,
    translateX: 0,
    translateY: 0,
    scaleX: signOf(bg.transform.scaleX) * (pixel.metresPerPixelX / metresPerSceneUnit),
    scaleY: signOf(bg.transform.scaleY) * (pixel.metresPerPixelY / metresPerSceneUnit),
  };
  const anchor = bg.calibration.pointA;
  const world = applyAffine(rasterToSceneAffine(bg), anchor);
  const local = applyAffine(rasterToSceneAffine({ transform: scaled, naturalBounds: bg.naturalBounds }), anchor);
  return { ...scaled, translateX: world.x - local.x, translateY: world.y - local.y };
}
