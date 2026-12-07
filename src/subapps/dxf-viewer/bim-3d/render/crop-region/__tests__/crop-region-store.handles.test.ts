/**
 * @fileoverview 🧭 **Α — οι 8 λαβές του crop region αλλάζουν το σωστό μέγεθος** — `CropRegionStore.updateHandleDrag`
 * (ADR-366 §C.6.Q6 · ADR-957 §3.30 · CompassHandle SSoT Φ6).
 * @related ../CropRegionStore.ts · lib/geometry/compass-handle.ts
 *
 * Χρυσό: γράφτηκε και πέρασε ΠΡΙΝ από τη Φ6, με το παλιό λεξιλόγιο (`tl/tc…`). Μετά τη Φ6 άλλαξε ΜΟΝΟ η στήλη
 * κλειδιού (`compass`)· τα αναμενόμενα ορθογώνια είναι byte-ίδια. Τα σημεία-στόχοι είναι literal, ΟΧΙ από το
 * `compassHandleSign` — αλλιώς μια μετάλλαξη του προσήμου θα μετακινούσε και τον στόχο και θα περνούσε.
 */

import { useCropRegionStore } from '../CropRegionStore';
import type { CropHandle } from '../CropRegionStore';
import type { CropRegionRect } from '../../../stores/ViewMode3DStore';

const START: CropRegionRect = { x: 0.2, y: 0.3, w: 0.4, h: 0.3 };

interface Row {
  readonly old: 'tl' | 'tc' | 'tr' | 'ml' | 'mr' | 'bl' | 'bc' | 'br';
  readonly compass: CropHandle;
  readonly px: number;
  readonly py: number;
  readonly expected: CropRegionRect;
}

/** Ο άξονας που η λαβή ΔΕΝ πιάνει παίρνει σημείο μακριά (0.95 / 0.05): πρέπει να αγνοηθεί. */
const ROWS: readonly Row[] = [
  { old: 'tl', compass: 'nw', px: 0.1, py: 0.2, expected: { x: 0.1, y: 0.2, w: 0.5, h: 0.4 } },
  { old: 'tc', compass: 'n', px: 0.95, py: 0.2, expected: { x: 0.2, y: 0.2, w: 0.4, h: 0.4 } },
  { old: 'tr', compass: 'ne', px: 0.7, py: 0.2, expected: { x: 0.2, y: 0.2, w: 0.5, h: 0.4 } },
  { old: 'ml', compass: 'w', px: 0.1, py: 0.05, expected: { x: 0.1, y: 0.3, w: 0.5, h: 0.3 } },
  { old: 'mr', compass: 'e', px: 0.7, py: 0.05, expected: { x: 0.2, y: 0.3, w: 0.5, h: 0.3 } },
  { old: 'bl', compass: 'sw', px: 0.1, py: 0.8, expected: { x: 0.1, y: 0.3, w: 0.5, h: 0.5 } },
  { old: 'bc', compass: 's', px: 0.95, py: 0.8, expected: { x: 0.2, y: 0.3, w: 0.4, h: 0.5 } },
  { old: 'br', compass: 'se', px: 0.7, py: 0.8, expected: { x: 0.2, y: 0.3, w: 0.5, h: 0.5 } },
];

function dragHandle(handle: CropHandle, px: number, py: number): CropRegionRect | null {
  useCropRegionStore.setState({ editState: 'editing', rectangle: { ...START }, selectedHandle: null });
  useCropRegionStore.getState().startHandleDrag(handle);
  useCropRegionStore.getState().updateHandleDrag(px, py);
  return useCropRegionStore.getState().rectangle;
}

function expectRect(actual: CropRegionRect | null, expected: CropRegionRect): void {
  expect(actual).not.toBeNull();
  const r = actual as CropRegionRect;
  expect(r.x).toBeCloseTo(expected.x, 10);
  expect(r.y).toBeCloseTo(expected.y, 10);
  expect(r.w).toBeCloseTo(expected.w, 10);
  expect(r.h).toBeCloseTo(expected.h, 10);
}

afterEach(() => {
  useCropRegionStore.getState().reset();
});

describe('CropRegionStore.updateHandleDrag — οι 8 λαβές', () => {
  it.each(ROWS.map((row) => [row.old, row.compass, row] as const))(
    'η λαβή %s (%s) σέρνεται προς τα έξω και αλλάζει ΜΟΝΟ τις πλευρές της',
    (_old, _compass, row) => {
      expectRect(dragHandle(row.compass, row.px, row.py), row.expected);
    },
  );
});

describe('CropRegionStore.updateHandleDrag — όρια', () => {
  it('γωνία πάνω-αριστερά πέρα από το 0 ⇒ κόβεται στο 0', () => {
    expectRect(dragHandle('nw', -0.5, -0.5), { x: 0, y: 0, w: 0.6, h: 0.6 });
  });

  it('γωνία κάτω-δεξιά πέρα από το 1 ⇒ κόβεται στο 1', () => {
    expectRect(dragHandle('se', 1.5, 1.5), { x: 0.2, y: 0.3, w: 0.8, h: 0.7 });
  });

  it('γωνία πάνω-αριστερά πέρα από την απέναντι πλευρά ⇒ ελάχιστο 0.01', () => {
    expectRect(dragHandle('nw', 0.9, 0.9), { x: 0.59, y: 0.59, w: 0.01, h: 0.01 });
  });

  it('γωνία κάτω-δεξιά πέρα από την απέναντι πλευρά ⇒ ελάχιστο 0.01', () => {
    expectRect(dragHandle('se', 0, 0), { x: 0.2, y: 0.3, w: 0.01, h: 0.01 });
  });

  it('χωρίς επιλεγμένη λαβή ⇒ καμία αλλαγή', () => {
    useCropRegionStore.setState({ editState: 'editing', rectangle: { ...START }, selectedHandle: null });
    useCropRegionStore.getState().updateHandleDrag(0.9, 0.9);
    expectRect(useCropRegionStore.getState().rectangle, START);
  });
});
