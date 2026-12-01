/**
 * ADR-920 §14.15 — ποια layers ενός DXF κρατούν υψόμετρα, ποιες οικογένειες ετικετών, και τι μένει έξω.
 * Fixture με το ΣΧΗΜΑ του `file_c34cfa74…`: `ΥΨΟΜΕΤΡΑ` = 14 × `Ηκρ.=…` (κράσπεδο) + 6 × `Η=…` (έδαφος), εύρος 93,24–97,45 ·
 * `ΑΡΙΘΜΟΙ_ΟΙΚΟΠΕΔΩΝ` = το ΚΑΕΚ `190435307001` · `ΚΕΙΜΕΝΑ` = σχόλια.
 */

import { scanDxfSurvey } from '../dxf-survey-points';
import { surveyOutlierSpots } from '../survey-elevation-outliers';
import {
  proposedDxfSurveyChoice,
  proposedSurveyLayers,
  surveyLayerCensusOf,
  surveyPointsOfChoice,
  surveyPrefixCensusOf,
} from '../survey-layers';

const entities = (records: readonly string[]): string =>
  ['0', 'SECTION', '2', 'ENTITIES', ...records, '0', 'ENDSEC', '0', 'EOF'].join('\n');
const text = (layer: string, x: number, label: string): string =>
  ['0', 'TEXT', '8', layer, '10', String(x), '20', '1', '40', '0.4', '1', label].join('\n');

const CURB = [95.78, 95.61, 95.44, 95.3, 95.12, 94.98, 94.8, 94.66, 94.51, 94.33, 94.2, 93.95, 93.61, 93.24];
const GROUND = [95.66, 96.1, 96.48, 96.9, 97.2, 97.45];

function realFileScan() {
  return scanDxfSurvey(entities([
    ...CURB.map((z, i) => text('ΥΨΟΜΕΤΡΑ', i, `Ηκρ.=${z.toFixed(2)}`)),
    ...GROUND.map((z, i) => text('ΥΨΟΜΕΤΡΑ', 100 + i, `Η=${z.toFixed(2)}`)),
    text('ΑΡΙΘΜΟΙ_ΟΙΚΟΠΕΔΩΝ', 500, '190435307001'),
    text('ΚΕΙΜΕΝΑ', 600, 'ΟΔΟΣ ΠΑΤΗΣΙΩΝ'),
  ]));
}

describe('surveyLayerCensusOf — the real file, read correctly', () => {
  it('ΥΨΟΜΕΤΡΑ: 20 elevations, range 93.24–97.45, NO outlier (the «9.737» was a misread label, not an outlier)', () => {
    const row = surveyLayerCensusOf(realFileScan()).find((r) => r.layer === 'ΥΨΟΜΕΤΡΑ');
    expect(row).toMatchObject({ spots: 20, zMin: 93.24, zMax: 97.45, outlierZ: [], proposed: true });
  });

  it('counts the label families of the layer — Ηκρ.= 14 · Η= 6', () => {
    const row = surveyLayerCensusOf(realFileScan()).find((r) => r.layer === 'ΥΨΟΜΕΤΡΑ');
    expect(row?.prefixes).toEqual([{ prefix: 'Ηκρ.=', spots: 14 }, { prefix: 'Η=', spots: 6 }]);
  });

  it('proposes ONLY the elevation layer — never the ΚΑΕΚ layer (mutation «propose every layer» ⇒ red)', () => {
    expect(proposedSurveyLayers(realFileScan())).toEqual(['ΥΨΟΜΕΤΡΑ']);
    const kaek = surveyLayerCensusOf(realFileScan()).find((r) => r.layer === 'ΑΡΙΘΜΟΙ_ΟΙΚΟΠΕΔΩΝ');
    expect(kaek).toMatchObject({ proposed: false, evidence: expect.arrayContaining(['name-foreign']) });
  });

  it('prose is not an elevation: ΚΕΙΜΕΝΑ never enters the census', () => {
    expect(surveyLayerCensusOf(realFileScan()).map((r) => r.layer)).not.toContain('ΚΕΙΜΕΝΑ');
  });
});

describe('DxfSurveyChoice — the human decision', () => {
  it('the proposal keeps EVERY prefix (Carlson: empty Prefix Filter · Civil 3D: every selected text)', () => {
    const choice = proposedDxfSurveyChoice(realFileScan());
    expect(choice).toEqual({ layers: ['ΥΨΟΜΕΤΡΑ'], excludedPrefixes: [], includeOutliers: false });
    expect(surveyPointsOfChoice(realFileScan(), choice)).toHaveLength(20);
  });

  it('dropping a family drops exactly its spots — Ηκρ.= out ⇒ the 6 ground elevations remain', () => {
    const scan = realFileScan();
    const points = surveyPointsOfChoice(scan, { ...proposedDxfSurveyChoice(scan), excludedPrefixes: ['Ηκρ.='] });
    expect(points.map((p) => p.z)).toEqual(GROUND);
  });

  it('the prefix census follows the CHOSEN layers and merges them', () => {
    const scan = realFileScan();
    const census = surveyLayerCensusOf(scan);
    expect(surveyPrefixCensusOf(census, proposedDxfSurveyChoice(scan))).toEqual([
      { prefix: 'Ηκρ.=', spots: 14 }, { prefix: 'Η=', spots: 6 },
    ]);
    expect(surveyPrefixCensusOf(census, { layers: ['ΥΨΟΜΕΤΡΑ', 'ΑΡΙΘΜΟΙ_ΟΙΚΟΠΕΔΩΝ'], excludedPrefixes: [], includeOutliers: false }))
      .toEqual([{ prefix: 'Ηκρ.=', spots: 14 }, { prefix: 'Η=', spots: 6 }, { prefix: '', spots: 1 }]);
    expect(surveyPrefixCensusOf(census, { layers: [], excludedPrefixes: [], includeOutliers: false })).toEqual([]);
  });

  it('an excluded prefix never removes a surveyed POINT (POINTs have no family)', () => {
    const point = ['0', 'POINT', '8', 'ΥΨΟΜΕΤΡΑ', '10', '1', '20', '2', '30', '95.5'].join('\n');
    const scan = scanDxfSurvey(entities([point, text('ΥΨΟΜΕΤΡΑ', 3, '95.6')]));
    const points = surveyPointsOfChoice(scan, { layers: ['ΥΨΟΜΕΤΡΑ'], excludedPrefixes: [''], includeOutliers: false });
    expect(points.map((p) => p.z)).toEqual([95.5]);
  });
});

describe('outliers stay a safety net', () => {
  it('a real typo in the layer (missing decimal point) is flagged and excluded unless the human keeps it', () => {
    const scan = scanDxfSurvey(entities([
      ...GROUND.map((z, i) => text('ΥΨΟΜΕΤΡΑ', i, `Η=${z.toFixed(2)}`)),
      text('ΥΨΟΜΕΤΡΑ', 99, 'Η=9566'),
    ]));
    expect([...surveyOutlierSpots(scan)].map((s) => s.point.z)).toEqual([9566]);
    const choice = proposedDxfSurveyChoice(scan);
    expect(surveyPointsOfChoice(scan, choice)).toHaveLength(GROUND.length);
    expect(surveyPointsOfChoice(scan, { ...choice, includeOutliers: true })).toHaveLength(GROUND.length + 1);
  });
});
