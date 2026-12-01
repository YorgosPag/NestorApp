/**
 * @fileoverview **Ακραία υψόμετρα μέσα σε ένα layer — σημαδεμένα, ποτέ σιωπηλά πεταμένα** (ADR-920 §14.15).
 * @related ./survey-layer-config (το κατώφλι και ο λόγος του) · @/lib/statistics/median (ο ΕΝΑΣ διάμεσος / MAD του `src/lib`) ·
 *   ./survey-layers (η απογραφή τα δείχνει, η επιλογή τα εξαιρεί εκτός αν ο άνθρωπος τα κρατήσει)
 * @module lib/terrain/survey-import/survey-elevation-outliers
 *
 * 🔑 Ανά **layer**, όχι σε όλο το αρχείο: δύο layers μπορεί νόμιμα να έχουν άλλο εύρος (π.χ. οικόπεδο και δρόμος). Ένα
 *   υψόμετρο που ξεφεύγει από το ΔΙΚΟ του layer είναι σχεδόν πάντα λάθος γραφής (λείπει η υποδιαστολή, λάθος ψηφίο).
 * 🔑 MAD = 0 (όλες οι τιμές ίδιες, εκτός λίγων) ⇒ **κανένα σημάδι**: χωρίς διασπορά, «ακραίο» δεν ορίζεται, και ένα
 *   επίπεδο οικόπεδο με ένα σκαλοπάτι δεν πρέπει να χάσει το σκαλοπάτι του.
 *
 * Καθαρό: κανένα I/O, δεν πετά.
 */

import { median, medianAbsoluteDeviation } from '@/lib/statistics/median';

import type { DxfSurveyScan, DxfSurveySpot } from './dxf-survey-points';
import {
  MODIFIED_Z_SCALE,
  SURVEY_ELEVATION_OUTLIER_MIN_SAMPLE,
  SURVEY_ELEVATION_OUTLIER_MODIFIED_Z,
} from './survey-layer-config';

/** Οι θέσεις (δείκτες) των ακραίων τιμών — modified z-score πάνω από το κατώφλι. */
export function elevationOutlierIndexes(values: readonly number[]): number[] {
  if (values.length < SURVEY_ELEVATION_OUTLIER_MIN_SAMPLE) return [];
  const centre = median(values);
  const spread = medianAbsoluteDeviation(values);
  if (spread === 0) return [];
  const outliers: number[] = [];
  values.forEach((value, index) => {
    if ((MODIFIED_Z_SCALE * Math.abs(value - centre)) / spread > SURVEY_ELEVATION_OUTLIER_MODIFIED_Z) outliers.push(index);
  });
  return outliers;
}

/** Τα ακραία σημεία κάθε layer του αρχείου (ίδια αντικείμενα με το `scan.spots`). */
export function surveyOutlierSpots(scan: DxfSurveyScan): ReadonlySet<DxfSurveySpot> {
  const byLayer = new Map<string, DxfSurveySpot[]>();
  for (const spot of scan.spots) {
    const spots = byLayer.get(spot.layer);
    if (spots) spots.push(spot);
    else byLayer.set(spot.layer, [spot]);
  }
  const outliers = new Set<DxfSurveySpot>();
  for (const spots of byLayer.values()) {
    for (const index of elevationOutlierIndexes(spots.map((spot) => spot.point.z ?? 0))) outliers.add(spots[index]);
  }
  return outliers;
}
