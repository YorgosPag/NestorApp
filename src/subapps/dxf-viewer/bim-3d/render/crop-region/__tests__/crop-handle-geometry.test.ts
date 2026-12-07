/**
 * @fileoverview 🧭 **Β — πού κάθονται οι 8 λαβές του crop region** (ADR-366 §C.6.Q6 · ADR-957 §3.30 · CompassHandle SSoT Φ6).
 * @related ../CropRegionOverlay.tsx · lib/geometry/compass-handle.ts
 *
 * Χρυσό: γράφτηκε και πέρασε ΠΡΙΝ από τη Φ6, πάνω στον χειρόγραφο χάρτη `handlePosition`. Τα αναμενόμενα (pixels)
 * είναι literal και δεν αλλάζουν· μετά τη Φ6 κρίνουν το `cropHandlePoint` (κέντρο ± πρόσημο·μισό, από τη ΜΙΑ πυξίδα).
 */

import { CROP_HANDLES, cropHandlePoint } from '../crop-handle-geometry';

const RECT = { x: 0.2, y: 0.3, w: 0.4, h: 0.3 };
const CW = 1000;
const CH = 500;

/** lx 200 · mx 400 · rx 600 — ty 150 · my 225 · by 300. */
const ROWS = [
  ['tl', 'nw', 200, 150],
  ['tc', 'n', 400, 150],
  ['tr', 'ne', 600, 150],
  ['ml', 'w', 200, 225],
  ['mr', 'e', 600, 225],
  ['bl', 'sw', 200, 300],
  ['bc', 's', 400, 300],
  ['br', 'se', 600, 300],
] as const;

describe('θέσεις των 8 λαβών του crop region', () => {
  it.each(ROWS)('η λαβή %s (%s) κάθεται στο (%d, %d)', (_old, compass, left, top) => {
    const p = cropHandlePoint(compass, RECT, CW, CH);
    expect(p.left).toBeCloseTo(left, 9);
    expect(p.top).toBeCloseTo(top, 9);
  });

  it('CROP_HANDLES = και οι 8 λαβές, μία φορά η καθεμία, με τη σειρά απόδοσης', () => {
    expect(CROP_HANDLES).toEqual(ROWS.map(([, compass]) => compass));
  });
});
