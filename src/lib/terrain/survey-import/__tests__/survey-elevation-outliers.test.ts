/**
 * ADR-920 §14.15 — modified z-score > 3,5 (Iglewicz–Hoaglin) ανά layer: σημάδι, ποτέ σιωπηλή διαγραφή.
 */

import { elevationOutlierIndexes } from '../survey-elevation-outliers';
import { SURVEY_ELEVATION_OUTLIER_MIN_SAMPLE } from '../survey-layer-config';

describe('elevationOutlierIndexes', () => {
  it('flags a value written without its decimal point among ground elevations', () => {
    expect(elevationOutlierIndexes([95.66, 96.1, 96.48, 9566, 96.9, 97.2])).toEqual([3]);
  });

  it('flags nothing on an honest slope (93.24 → 97.45)', () => {
    expect(elevationOutlierIndexes([93.24, 93.95, 94.51, 95.12, 95.66, 96.48, 97.2, 97.45])).toEqual([]);
  });

  it('flags nothing below the minimum sample — a median of four is not yet «the ground»', () => {
    const few = [95, 96, 97, 9566].slice(0, SURVEY_ELEVATION_OUTLIER_MIN_SAMPLE - 1);
    expect(elevationOutlierIndexes(few)).toEqual([]);
  });

  it('MAD = 0 (a flat plot with one step) flags nothing — without spread «outlier» is undefined', () => {
    expect(elevationOutlierIndexes([100, 100, 100, 100, 100, 101.5])).toEqual([]);
  });
});
