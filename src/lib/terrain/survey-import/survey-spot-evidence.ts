/**
 * @fileoverview **Πόσα υψόμετρα θα δημοσίευε αυτό το αρχείο τοπογραφικού;** — ο μετρητής του τεκμηρίου (ADR-866 §2.15 Φ3 ·
 *   ADR-920 §14.15).
 * @related ./survey-file-read (ο ΕΝΑΣ αναγνώστης) · ./survey-layers (η πρόταση layers) · ./survey-points (μονάδα, mm) ·
 *   ./survey-upload-preparation (ο κριτής της πόρτας) · services/floorplans/publish-raster.service (ο γραφέας του manifest) ·
 *   services/floorplans/publish-raster (`publishRasterSurveySpotHeightsOf`, η ανάγνωση στη φόρμα)
 * @module lib/terrain/survey-import/survey-spot-evidence
 *
 * 🔑 **Η υπόσχεση του κουμπιού = η ανάγνωση ΚΑΙ η ετυμηγορία της θέσης «Ανάγλυφο»**, με τις ΙΔΙΕΣ προεπιλογές που θα δει ο
 *   άνθρωπος όταν πατήσει: ίδιος αναγνώστης (`readSurveyFile`) · ίδια πρόταση layers (`proposedSurveyLayers`) · ίδια
 *   προεπιλεγμένη μονάδα (`preselectedSurveyUnit`) · ίδιος κριτής (`prepareSurveyUpload`, ο κώδικας της πόρτας).
 *   🔴 Μέχρι το `dxf 6` η μέτρηση ήταν «κάθε αριθμητικό TEXT» ⇒ ένα ΚΑΕΚ φούσκωνε το πλήθος ΚΑΙ έριχνε την πόρτα.
 * 🔑 `0` = «δεν υπόσχεται τίποτα»: κανένα υψόμετρο στα προτεινόμενα layers, μονάδα που μόνο ο άνθρωπος μπορεί να πει, ή
 *   σημεία που ο κριτής θα αρνιόταν. Ο άνθρωπος μπορεί ακόμη να ανεβάσει το αρχείο από τη θέση και να αποφασίσει ο ίδιος.
 *
 * Καθαρό: κανένα I/O, δεν πετά (ο αναγνώστης επιστρέφει άρνηση με όνομα, ποτέ εξαίρεση).
 */

import { readSurveyFile, type SurveyFileRead } from './survey-file-read';
import { preselectedSurveyUnit, surveyPointsOf } from './survey-points';
import { prepareSurveyUpload } from './survey-upload-preparation';

/** Ο DXF δεν έχει στήλες: η αντιστοίχιση είναι πάντα κενή. */
const NO_MAPPING = [] as const;

/** Τα υψόμετρα που θα περνούσαν την πόρτα με τις προεπιλογές της θέσης — μόνο ο δρόμος DXF τα δίνει χωρίς απόφαση στηλών. */
export function surveySpotHeightsOf(read: SurveyFileRead): number {
  if (read.road !== 'dxf') return 0;
  const { points } = surveyPointsOf(read, NO_MAPPING, preselectedSurveyUnit(read, NO_MAPPING));
  if (points.length === 0) return 0;
  return prepareSurveyUpload(points).ok ? points.length : 0;
}

/** Διάβασε και μέτρησε — για τον γραφέα του manifest (DXF που ήδη άνοιξε). */
export async function countSurveySpotHeights(fileName: string, bytes: Uint8Array): Promise<number> {
  return surveySpotHeightsOf(await readSurveyFile(fileName, bytes));
}
