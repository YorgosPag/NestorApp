/**
 * ΧΡΥΣΗ ΙΣΟΔΥΝΑΜΙΑ — εκστρατεία «μετατροπή μοιρών ↔ ακτινίων», παρτίδα 1, ομάδα **σκάλα winder**
 * (`services/building-code/engines/gate-stair-checker.ts`, ADR-962).
 *
 * Ζει **μέσα** στο `dxf-viewer` και όχι στο `src/lib` μαζί με τις υπόλοιπες ομάδες: χρειάζεται το
 * `buildDefaultStairParams` και το `stair-winder-balanced-band`, που ΔΕΝ είναι δημόσια επιφάνεια του
 * subapp (CHECK 3.62). Η επιφάνεια δεν διευρύνεται για χάρη ενός test (απόφαση ed 2026-12-06).
 *
 * Το JSON είναι η **ίδια** καταγραφή με τα υπόλοιπα (πριν από την αλλαγή), μεταφερμένη αυτούσια από το
 * `src/lib/geometry/__tests__/angle-conversion-lib-services.golden.json`. **Ίδια bits** (`−0` ως `+0`).
 *
 * Το `gate-stair-checker` επιστρέφει μόνο κλειδιά i18n· η γωνία του φαίνεται στο **όρισμα** που δίνει στο
 * `computeBalancedBandPlan`, γι' αυτό καταγράφεται το όρισμα (η πραγματική συνάρτηση εκτελείται κανονικά).
 *
 * ⛔ ΜΗΝ ξαναγράψεις το JSON για να περάσει.
 */

import { join } from 'node:path';

import { deepFloat64Bits, goldenFixture, type DeepBits } from '@/test-utils/golden-bits';
import { gateStairChecker } from '@/services/building-code/engines/gate-stair-checker';
import { buildDefaultStairParams } from '../../../../hooks/drawing/stair-completion';
import type { StairParams } from '../../../types/stair-types';

const mockRecordedBandPlanInputs: unknown[] = [];

jest.mock('../stair-winder-balanced-band', () => {
  const actual = jest.requireActual<typeof import('../stair-winder-balanced-band')>('../stair-winder-balanced-band');
  return {
    ...actual,
    computeBalancedBandPlan: (input: Parameters<typeof actual.computeBalancedBandPlan>[0]) => {
      mockRecordedBandPlanInputs.push(input);
      return actual.computeBalancedBandPlan(input);
    },
  };
});

function stair(): DeepBits {
  mockRecordedBandPlanInputs.length = 0;
  const base = buildDefaultStairParams({ x: 0, y: 0 }, 0);
  const winders: StairParams['variant'][] = [
    ...[90, -90, 45, 180, 33.3, 7, ...Array.from({ length: 40 }, (_, k) => -170.3 + k * 8.61)].map((turnAngle): StairParams['variant'] => ({ kind: 'winder', turnAngle, winderCount: 3, winderMethod: 'equal-going' })),
    { kind: 'winder', turnAngle: 135, winderCount: 7, winderMethod: 'equal-going' },
  ];
  for (const variant of winders) gateStairChecker({ params: { ...base, variant }, codeProfile: 'nok' });
  return deepFloat64Bits(mockRecordedBandPlanInputs);
}

const GROUP = 'services/gate-stair-checker[band-plan input]';

type Golden = Record<string, DeepBits>;

describe('angle-conversion golden (παρτίδα 1) — σκάλα winder, ΙΔΙΑ bits με την καταγραφή', () => {
  let golden: Golden;

  beforeAll(() => {
    golden = goldenFixture<Golden>(join(__dirname, 'angle-conversion-gate-stair.golden.json'), () => ({ [GROUP]: stair() }));
  });

  it('καλύπτει ακριβώς την ομάδα', () => {
    expect(Object.keys(golden)).toEqual([GROUP]);
  });

  it('η καταγραφή είναι ουσιαστική (όχι κενή/null)', () => {
    expect(JSON.stringify(golden[GROUP])).toMatch(/turnRad/);
  });

  it(GROUP, () => {
    expect(stair()).toEqual(golden[GROUP]);
  });
});
