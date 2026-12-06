/**
 * ΧΡΥΣΗ ΙΣΟΔΥΝΑΜΙΑ — οι 7 σημερινοί βοηθοί περιστροφής σημείου/διανύσματος (Φ1 της εκστρατείας
 * «περιστροφή σημείου», `HANDOFFS/2026-12-06_point-rotation-ssot_plan.md`).
 *
 * Το `point-rotation.golden.json` καταγράφεται **ΠΡΙΝ** οι βοηθοί γίνουν λεπτές αναθέσεις στο
 * `src/lib/geometry/point-rotation.ts`. Μετά την αλλαγή πρέπει να βγαίνουν **ίδια bits**
 * (με το `−0` ως `+0`, απόφαση ed (δ)).
 *
 * Οι βοηθοί με ακτίνια δέχονται την **ίδια λίστα αριθμών** ως ακτίνια (όχι μετατροπή): το golden
 * κρίνει τον βοηθό, όχι τη γωνία.
 *
 * Καταγραφή (μία φορά, στον ΣΗΜΕΡΙΝΟ κώδικα): `GOLDEN_RECORD=1 npx jest <αυτό το αρχείο>`.
 * ⛔ ΜΗΝ ξαναγράψεις το JSON για να περάσει.
 */

import { join } from 'node:path';

import { goldenFixture, numberFieldBits } from '@/test-utils/golden-bits';
import type { Point2D } from '../../rendering/types/Types';
import { rotatePoint as rotatePointDeg } from '../rotation-math';
import { rotatePoint as rotatePointRad } from '../../rendering/entities/shared/geometry-vector-utils';
import { rotateVector as rotateVectorDeg } from '../../bim/grips/grip-math';
import { rotateVector as rotateVectorRad } from '../../systems/dimensions/builders/shared-geometry-helpers';
import { rotateVec } from '../../bim/geometry/stairs/stair-geometry-shared';
import { rotate as rotatePerimeter } from '../../bim/walls/perimeter-polygon-math';
import { rotate as rotateColumn } from '../../bim/columns/column-grip-utils';

const ANGLES = [0, 90, 180, -90, 7, 45, 33.3, -179.9, 1e-9] as const;

const POINTS: readonly Point2D[] = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: 1, y: -3.5 },
  { x: -3.5, y: 1e6 },
  { x: 1e6, y: 1e-6 },
  { x: 1e-6, y: -3.5 },
];

const PIVOTS: readonly Point2D[] = [
  { x: 0, y: 0 },
  { x: 1, y: -3.5 },
  { x: 1e6, y: 1e-6 },
  { x: -3.5, y: 1e6 },
];

type Bits = Record<string, string>;
type Golden = Record<string, Record<string, Bits>>;

const key = (angle: number, p: Point2D, pivot?: Point2D): string =>
  pivot ? `${angle}|${p.x},${p.y}|${pivot.x},${pivot.y}` : `${angle}|${p.x},${p.y}`;

function aboutPivot(fn: (p: Point2D, pivot: Point2D, angle: number) => Point2D): Record<string, Bits> {
  const out: Record<string, Bits> = {};
  for (const angle of ANGLES) for (const p of POINTS) for (const pivot of PIVOTS) out[key(angle, p, pivot)] = numberFieldBits(fn(p, pivot, angle));
  return out;
}

function aboutOrigin(fn: (v: Point2D, angle: number) => Point2D): Record<string, Bits> {
  const out: Record<string, Bits> = {};
  for (const angle of ANGLES) for (const v of POINTS) out[key(angle, v)] = numberFieldBits(fn(v, angle));
  return out;
}

const HELPERS: Record<string, () => Record<string, Bits>> = {
  'rotation-math.rotatePoint[deg]': () => aboutPivot(rotatePointDeg),
  'geometry-vector-utils.rotatePoint[rad]': () => aboutPivot(rotatePointRad),
  'grip-math.rotateVector[deg]': () => aboutOrigin(rotateVectorDeg),
  'shared-geometry-helpers.rotateVector[rad]': () => aboutOrigin(rotateVectorRad),
  'stair-geometry-shared.rotateVec[rad]': () => aboutOrigin(rotateVec),
  'perimeter-polygon-math.rotate[rad]': () => aboutOrigin(rotatePerimeter),
  'column-grip-utils.rotate[deg]': () => aboutOrigin(rotateColumn),
};

function measure(): Golden {
  return Object.fromEntries(Object.entries(HELPERS).map(([name, run]) => [name, run()]));
}

describe('point-rotation golden — οι 7 βοηθοί δίνουν τα ΙΔΙΑ bits με την καταγραφή', () => {
  const golden = goldenFixture<Golden>(join(__dirname, 'point-rotation.golden.json'), measure);

  it('καλύπτει ακριβώς τους 7 βοηθούς', () => {
    expect(Object.keys(golden).sort()).toEqual(Object.keys(HELPERS).sort());
  });

  it.each(Object.keys(HELPERS))('%s', (name) => {
    expect(HELPERS[name]()).toEqual(golden[name]);
  });
});
