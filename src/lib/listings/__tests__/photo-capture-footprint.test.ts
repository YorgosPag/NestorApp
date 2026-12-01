/**
 * @fileoverview 🛰️ **ΤΟ ΑΠΟΤΥΠΩΜΑ ΜΙΑΣ ΚΑΘΕΤΗΣ ΛΗΨΗΣ** — γεωμετρία και πρόταση από τα μεταδεδομένα (ADR-897 §3.14).
 * @related lib/listings/photo-capture-footprint
 *
 * Τρεις ερωτήσεις: *«πέφτουν οι γωνίες εκεί που τις βάζει το SVG `rotate()`;»* · *«βγαίνει σωστό το πλάτος εδάφους από
 * ύψος + φακό;»* · *«προτείνεται ποτέ μέγεθος που η πόρτα θα απέρριπτε;»*.
 */

import { degToRad } from '@/lib/geometry/angle';
import {
  footprintCorners,
  footprintExtentFromMeters,
  footprintGroundWidthMeters,
  footprintSize,
  isNadirPitch,
  MAX_FOOTPRINT_EXTENT,
} from '@/lib/listings/photo-capture-footprint';

const IMAGE = { width: 2000, height: 1000 };
const SPOT = { x: 0.5, y: 0.5, headingRad: 0, extent: 0.2, aspect: 0.5 };

describe('footprintSize / footprintCorners', () => {
  it('το πλάτος είναι κλάσμα του ΠΛΑΤΟΥΣ, το ύψος από την αναλογία της φωτογραφίας', () => {
    expect(footprintSize(SPOT, IMAGE)).toEqual({ width: 400, height: 200 });
  });

  it('χωρίς περιστροφή: πάνω-αριστερά, πάνω-δεξιά, κάτω-δεξιά, κάτω-αριστερά', () => {
    const corners = footprintCorners(SPOT, IMAGE);
    expect(corners.map(({ x, y }) => [Math.round(x), Math.round(y)])).toEqual([[800, 400], [1200, 400], [1200, 600], [800, 600]]);
  });

  it('90° δεξιόστροφα: η πάνω πλευρά κοιτάζει ανατολικά (ίδια σύμβαση με τον κώνο)', () => {
    const [topLeft, topRight] = footprintCorners({ ...SPOT, headingRad: Math.PI / 2 }, IMAGE);
    // Η πάνω πλευρά είναι πλέον κάθετη, στα ΔΕΞΙΑ του κέντρου.
    expect(topLeft.x).toBeCloseTo(1100, 6);
    expect(topRight.x).toBeCloseTo(1100, 6);
    expect(topLeft.y).toBeCloseTo(300, 6);
    expect(topRight.y).toBeCloseTo(700, 6);
  });
});

describe('isNadirPitch — ±15° γύρω από το −90°', () => {
  it.each([
    [degToRad(-90), true],
    [degToRad(-76), true],
    [degToRad(-104), true],
    [degToRad(-74), false],
    [degToRad(-45), false],
    [0, false],
    [null, false],
    [Number.NaN, false],
  ])('%p ⇒ %p', (pitch, expected) => {
    expect(isNadirPitch(pitch)).toBe(expected);
  });
});

describe('πλάτος εδάφους και κλάσμα κάτοψης', () => {
  it('30 m με πεδίο 73,7° (DJI 24 mm) ⇒ ≈ 45 m εδάφους', () => {
    expect(footprintGroundWidthMeters(30, degToRad(73.7))).toBeCloseTo(2 * 30 * Math.tan(degToRad(36.85)), 6);
  });

  it.each([[null, 1], [30, null], [0, 1], [-5, 1], [30, Math.PI]])('ύψος %p, πεδίο %p ⇒ null (ποτέ μαντεψιά)', (altitude, fov) => {
    expect(footprintGroundWidthMeters(altitude, fov)).toBeNull();
  });

  it('45 m × 20 px/m σε εικόνα 2000 px ⇒ 0,45 της κάτοψης', () => {
    expect(footprintExtentFromMeters(45, 20, 2000)).toBeCloseTo(0.45, 9);
  });

  it('χωρίς κλίμακα ή έξω από τα όρια της πόρτας ⇒ καμία πρόταση', () => {
    expect(footprintExtentFromMeters(45, null, 2000)).toBeNull();
    expect(footprintExtentFromMeters(45, 0, 2000)).toBeNull();
    expect(footprintExtentFromMeters(1000, 20, 2000)).toBeNull();
    expect(footprintExtentFromMeters((MAX_FOOTPRINT_EXTENT * 2000) / 20, 20, 2000)).toBeCloseTo(MAX_FOOTPRINT_EXTENT, 9);
  });
});
