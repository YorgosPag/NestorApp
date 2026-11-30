/**
 * ADR-340 §3.13 Β — ποια υπόβαθρα ακολουθούν την κλίμακα του αρχείου. Κλειδωμένο ή άλλης αναλογίας ⇒ ΜΠΛΟΚ ολόκληρης
 * της πράξης· χωρίς βαθμονόμηση ⇒ δεν αγγίζεται· ίδια κλίμακα ⇒ τίποτα (ιδεμποτικό)· `clear` ⇒ χάνει τον ισχυρισμό.
 */

import type { PageMeasurementScale } from '@/lib/files/measurement-scale';
import type { CalibrationData } from '@/subapps/dxf-viewer/floorplan-background/providers/types';
import { followingBackgroundRowOf, planBackgroundFollow, type FollowingBackgroundRow } from '../drawing-scale-follow';

const CALIBRATION: CalibrationData = {
  method: 'two-point', pointA: { x: 100, y: 100 }, pointB: { x: 500, y: 100 }, realDistance: 4, unit: 'm',
  rotationDerived: false, calibratedAt: 1, calibratedBy: 'u1', sceneUnits: 'm',
};

function row(extra: Partial<FollowingBackgroundRow> = {}): FollowingBackgroundRow {
  return {
    id: 'bg_1', providerId: 'image', naturalBounds: { width: 1000, height: 800 },
    transform: { translateX: 5, translateY: -3, scaleX: 0.01, scaleY: 0.01, rotation: 0 },
    calibration: CALIBRATION, locked: false, ...extra,
  };
}

/** 0,01 m/px × 1000 px = 10 m ανά πλάτος — ακριβώς ό,τι προβάλλει ήδη το `row()`. */
const CURRENT: PageMeasurementScale = {
  space: 'image', metresPerSourceWidth: 10, sourceAspect: 1.25,
  evidence: { kind: 'two-point', a: { x: 0.1, y: 0.125 }, b: { x: 0.5, y: 0.125 }, distance: 4, unit: 'm' },
  method: 'two-point', calibratedBy: 'u1', calibratedAt: '2026-11-30T00:00:00.000Z',
};
const DOUBLED: PageMeasurementScale = { ...CURRENT, metresPerSourceWidth: CURRENT.metresPerSourceWidth * 2 };
const PAGE_1 = { page: 1 };

describe('planBackgroundFollow', () => {
  it('νέα κλίμακα ⇒ νέα θέση για το βαθμονομημένο υπόβαθρο', () => {
    const plan = planBackgroundFollow([row()], PAGE_1, DOUBLED);
    expect(plan.kind).toBe('follow');
    expect(plan.kind === 'follow' && plan.follows).toEqual([expect.objectContaining({ kind: 'retransform', id: 'bg_1' })]);
  });

  it('ίδια κλίμακα ⇒ καμία αλλαγή (ιδεμποτικό)', () => {
    expect(planBackgroundFollow([row()], PAGE_1, CURRENT)).toEqual({ kind: 'follow', follows: [] });
  });

  it('χωρίς βαθμονόμηση ⇒ δεν αγγίζεται', () => {
    expect(planBackgroundFollow([row({ calibration: null })], PAGE_1, DOUBLED)).toEqual({ kind: 'follow', follows: [] });
  });

  it('άλλη σελίδα ⇒ κανένα υπόβαθρο (αποδίδουν τη σελίδα 1)', () => {
    expect(planBackgroundFollow([row()], { page: 2 }, DOUBLED)).toEqual({ kind: 'follow', follows: [] });
  });

  it('`clear` ⇒ η θέση μένει, ο μετρικός ισχυρισμός φεύγει', () => {
    expect(planBackgroundFollow([row()], PAGE_1, null)).toEqual({ kind: 'follow', follows: [{ kind: 'uncalibrate', id: 'bg_1' }] });
  });

  it('κλειδωμένο ⇒ ΜΠΛΟΚ ολόκληρης της πράξης, και για τα άλλα υπόβαθρα', () => {
    const plan = planBackgroundFollow([row({ id: 'bg_free' }), row({ id: 'bg_locked', locked: true })], PAGE_1, DOUBLED);
    expect(plan).toEqual({ kind: 'blocked', reason: 'background-locked', backgroundIds: ['bg_locked'] });
  });

  it('κλειδωμένο αλλά ήδη στη σωστή κλίμακα ⇒ δεν μπλοκάρει', () => {
    expect(planBackgroundFollow([row({ locked: true })], PAGE_1, CURRENT)).toEqual({ kind: 'follow', follows: [] });
  });

  it('άλλη αναλογία ⇒ ΜΠΛΟΚ (η κλίμακα είναι άλλου σχεδίου)', () => {
    const plan = planBackgroundFollow([row({ naturalBounds: { width: 1000, height: 1000 } })], PAGE_1, DOUBLED);
    expect(plan).toEqual({ kind: 'blocked', reason: 'background-mismatch', backgroundIds: ['bg_1'] });
  });
});

describe('followingBackgroundRowOf', () => {
  it('ελλιπές έγγραφο ⇒ `null`, ποτέ μαντεψιά', () => {
    expect(followingBackgroundRowOf('x', { providerId: 'image' })).toBeNull();
    expect(followingBackgroundRowOf('x', { providerId: 'dxf', naturalBounds: {}, transform: {} })).toBeNull();
  });

  it('απουσία `calibration` ⇒ `null` βαθμονόμηση· `locked` μόνο όταν είναι ρητά `true`', () => {
    const parsed = followingBackgroundRowOf('x', { providerId: 'pdf-page', naturalBounds: { width: 1, height: 1 }, transform: row().transform });
    expect(parsed).toMatchObject({ calibration: null, locked: false });
  });
});
