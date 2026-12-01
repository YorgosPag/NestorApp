/**
 * @fileoverview 🏔️ ADR-866 §2.15 Φ3 — ο μετρητής υψομέτρων είναι ο ΙΔΙΟΣ αναγνώστης με τη θέση «Ανάγλυφο».
 *
 * | Μετάλλαξη | Κοκκινίζει |
 * |---|---|
 * | μετρά POINT χωρίς Ζ / κάθε οντότητα | «σχέδιο χωρίς υψόμετρα ⇒ 0» |
 * | μετρά τον δρόμο «πίνακας» (CSV χωρίς επιβεβαιωμένες στήλες) | «μόνο ο δρόμος DXF» |
 * | πετά σε σκουπίδια αντί για 0 | «δεν πετά» |
 */

import { countSurveySpotHeights, surveySpotHeightsOf } from '../survey-spot-evidence';
import { SURVEY_SURFACE, SURVEY_TWO_POINTS, surveyDxfText } from './survey-spot-fixture';

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
const entities = (body: string): string => ['0', 'SECTION', '2', 'ENTITIES', body, '0', 'ENDSEC', '0', 'EOF'].join('\n');
const LINE = ['0', 'LINE', '8', '0', '10', '0', '20', '0', '11', '5', '21', '5'];
const line = LINE.join('\n');

describe('countSurveySpotHeights', () => {
  it('τοπογραφικό DXF με υψόμετρα που περνούν τον κριτή ⇒ το πλήθος τους', async () => {
    await expect(countSurveySpotHeights('plan.dxf', bytes(surveyDxfText(SURVEY_SURFACE, LINE)))).resolves.toBe(4);
  });

  it('υψόμετρα χωρίς επιφάνεια (δύο σημεία) ⇒ 0 — το κουμπί δεν υπόσχεται πόρτα που αρνείται (dxf 6)', async () => {
    await expect(countSurveySpotHeights('plan.dxf', bytes(surveyDxfText(SURVEY_TWO_POINTS)))).resolves.toBe(0);
  });

  it('σχέδιο χωρίς υψόμετρα ⇒ 0', async () => {
    await expect(countSurveySpotHeights('plan.dxf', bytes(entities(line)))).resolves.toBe(0);
  });

  it('μόνο ο δρόμος DXF μετρά — ένας πίνακας θέλει ακόμη την επιβεβαίωση στηλών του ανθρώπου', async () => {
    await expect(countSurveySpotHeights('points.csv', bytes('X;Y;Z\n1;2;3\n'))).resolves.toBe(0);
  });

  it('δεν πετά — σκουπίδια ⇒ 0', async () => {
    await expect(countSurveySpotHeights('plan.dxf', new Uint8Array([0, 1, 2, 255]))).resolves.toBe(0);
  });
});

describe('surveySpotHeightsOf', () => {
  it('άρνηση ⇒ 0', () => {
    expect(surveySpotHeightsOf({ road: 'refused', refusal: 'dwg' })).toBe(0);
  });
});
