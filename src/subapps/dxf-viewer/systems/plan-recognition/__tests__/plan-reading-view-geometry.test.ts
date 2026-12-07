/**
 * ⚓ ADR-929 Φ5.3β — η κατεύθυνση μιας λαβής της όψης **στην οθόνη** (`rectHandleScreenDirection`), από την ΙΔΙΑ προβολή
 * που ζωγραφίζει τη λαβή: ταυτοτική · γυρισμένη · κατοπτρισμένη · με προοπτική · εκφυλισμένη. Και η θέση της λαβής
 * (`rectHandlePoint`) από τον ΕΝΑ τόπο προσήμων (`compassHandleSign`).
 */

import type { PlanePoint } from '@/lib/geometry/homography';
import { RECT_HANDLES } from '../../../bim/plan-recognition/reading/plan-reading-view-edit';
import { rectHandlePoint, rectHandleScreenDirection } from '../plan-reading-view-geometry';

const R = { minX: 10, minY: 20, maxX: 50, maxY: 40 };
const IDENTITY = (p: PlanePoint): PlanePoint => p;

/** Γωνία πυξίδας στην οθόνη (0 = πάνω, δεξιόστροφα, y κάτω), στρογγυλή σε μοίρες. */
const compassDeg = (d: PlanePoint | null): number | null =>
  d === null ? null : ((Math.round((Math.atan2(d.x, -d.y) * 180) / Math.PI) % 360) + 360) % 360;

const degreesOf = (project: (p: PlanePoint) => PlanePoint): Record<string, number | null> =>
  Object.fromEntries(RECT_HANDLES.map((h) => [h, compassDeg(rectHandleScreenDirection(R, h, project))]));

describe('rectHandlePoint — γωνίες και μέσα πλευρών', () => {
  it('οι 8 θέσεις πάνω στο ορθογώνιο', () => {
    expect(RECT_HANDLES.map((h) => rectHandlePoint(R, h))).toEqual([
      { x: 10, y: 20 }, { x: 30, y: 20 }, { x: 50, y: 20 }, { x: 50, y: 30 },
      { x: 50, y: 40 }, { x: 30, y: 40 }, { x: 10, y: 40 }, { x: 10, y: 30 },
    ]);
  });
});

describe('rectHandleScreenDirection — η λαβή όπως φαίνεται', () => {
  it('ταυτοτική προβολή ⇒ η πυξίδα της λαβής (n = πάνω, γωνίες στις 45°, ανεξάρτητα από τις αναλογίες)', () => {
    expect(degreesOf(IDENTITY)).toEqual({ nw: 315, n: 0, ne: 45, e: 90, se: 135, s: 180, sw: 225, w: 270 });
  });

  it('γυρισμένη κατά 30° δεξιόστροφα ⇒ κάθε λαβή +30°', () => {
    const c = Math.cos(Math.PI / 6);
    const s = Math.sin(Math.PI / 6);
    const turned = (p: PlanePoint): PlanePoint => ({ x: c * p.x - s * p.y, y: s * p.x + c * p.y });
    expect(degreesOf(turned)).toEqual({ nw: 345, n: 30, ne: 75, e: 120, se: 165, s: 210, sw: 255, w: 300 });
  });

  it('κατοπτρισμένη στον x ⇒ η «ανατολική» λαβή δείχνει αριστερά, η ne πάνω-αριστερά', () => {
    const mirrored = (p: PlanePoint): PlanePoint => ({ x: -p.x, y: p.y });
    const deg = degreesOf(mirrored);
    expect([deg.e, deg.ne, deg.n]).toEqual([270, 315, 0]);
  });

  it('στρέβλωση (οριζόντιο shear) ⇒ η n ακολουθεί τη ΓΕΡΜΕΝΗ στήλη, η e μένει οριζόντια', () => {
    const sheared = (p: PlanePoint): PlanePoint => ({ x: p.x + p.y, y: p.y });
    const deg = degreesOf(sheared);
    expect([deg.n, deg.e]).toEqual([315, 90]);
  });

  it('εκφυλισμένη (όλα σε ένα σημείο) ή μηδενική πλευρά ⇒ null', () => {
    expect(rectHandleScreenDirection(R, 'ne', () => ({ x: 0, y: 0 }))).toBeNull();
    expect(rectHandleScreenDirection({ ...R, maxX: R.minX }, 'n', IDENTITY)).toBeNull();
  });
});
