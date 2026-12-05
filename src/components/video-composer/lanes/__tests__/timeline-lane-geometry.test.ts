/**
 * ADR-957 §3.21 — the lane geometry: the ONE time ↔ position mapping and the pure algebra of editing a box.
 */

import {
  applyLaneEdit,
  dragEdit,
  laneBoundaries,
  laneSpan,
  nudgeEdit,
  ratioAtClientX,
  secAtRatio,
  secPerPx,
  snapSec,
} from '../timeline-lane-geometry';

const LIMITS = { durationSec: 10, fps: 30 } as const;
const FRAME = 1 / 30;

describe('ratioAtClientX', () => {
  it('maps the pointer to a fraction of the element and clamps outside it', () => {
    expect(ratioAtClientX({ left: 100, width: 200 }, 200)).toBe(0.5);
    expect(ratioAtClientX({ left: 100, width: 200 }, 50)).toBe(0);
    expect(ratioAtClientX({ left: 100, width: 200 }, 400)).toBe(1);
  });
  it('a zero-width element ⇒ 0, never NaN', () => {
    expect(ratioAtClientX({ left: 0, width: 0 }, 10)).toBe(0);
  });
});

describe('laneSpan · secAtRatio · secPerPx', () => {
  it('positions a box by its times, as fractions of the lane', () => {
    expect(laneSpan({ startSec: 2, endSec: 5 }, 10)).toEqual({ start: 0.2, width: 0.3 });
  });
  it('a box past the end is cut at the lane, never wider than it', () => {
    expect(laneSpan({ startSec: 8, endSec: 15 }, 10)).toEqual({ start: 0.8, width: expect.closeTo(0.2) });
  });
  it('unknown duration ⇒ empty span at 0', () => {
    expect(laneSpan({ startSec: 1, endSec: 2 }, 0)).toEqual({ start: 0, width: 0 });
  });
  it('fraction → time and px → time', () => {
    expect(secAtRatio(0.25, 8)).toBe(2);
    expect(secAtRatio(2, 8)).toBe(8);
    expect(secPerPx(8, 800, 10)).toBe(0.1);
    expect(secPerPx(8, 0, 10)).toBe(0);
  });
});

describe('snapSec', () => {
  it('snaps to the nearest target within tolerance', () => {
    expect(snapSec(4.95, [3, 5, 7], 0.1)).toBe(5);
    expect(snapSec(4.5, [3, 5, 7], 0.1)).toBe(4.5);
  });
  it('picks the nearer of two targets in reach', () => {
    expect(snapSec(5.04, [5.1, 5], 0.2)).toBe(5);
  });
});

describe('applyLaneEdit — clamps to [0, duration] and one frame, keeps gaps absolute', () => {
  const item = { startSec: 2, endSec: 4 };
  it('move keeps the length and stops at both ends of the lane', () => {
    expect(applyLaneEdit(item, 'move', 1, LIMITS)).toEqual({ startSec: 3, endSec: 5, edge: 'move' });
    expect(applyLaneEdit(item, 'move', -5, LIMITS)).toEqual({ startSec: 0, endSec: 2, edge: 'move' });
    expect(applyLaneEdit(item, 'move', 50, LIMITS)).toEqual({ startSec: 8, endSec: 10, edge: 'move' });
  });
  it('trimming the start never passes the end minus one frame', () => {
    const change = applyLaneEdit(item, 'start', 5, LIMITS);
    expect(change.endSec).toBe(4);
    expect(change.startSec).toBeCloseTo(4 - FRAME, 9);
  });
  it('trimming the end never passes the duration nor the start plus one frame', () => {
    expect(applyLaneEdit(item, 'end', 50, LIMITS).endSec).toBe(10);
    expect(applyLaneEdit(item, 'end', -50, LIMITS).endSec).toBeCloseTo(2 + FRAME, 9);
  });
  it('lands on the frame grid', () => {
    const { startSec } = applyLaneEdit(item, 'start', 0.01, LIMITS);
    expect(Math.round(startSec * 30)).toBeCloseTo(startSec * 30, 9);
  });
});

describe('nudgeEdit — keyboard steps', () => {
  const item = { startSec: 2, endSec: 4 };
  it('one frame, or one second with Shift', () => {
    expect(nudgeEdit(item, 'move', 1, false, LIMITS).startSec).toBeCloseTo(2 + FRAME, 9);
    expect(nudgeEdit(item, 'end', -1, true, LIMITS)).toEqual({ startSec: 2, endSec: 3, edge: 'end' });
  });
  it('at the start of the lane a nudge left changes nothing', () => {
    expect(nudgeEdit({ startSec: 0, endSec: 1 }, 'move', -1, false, LIMITS)).toEqual({ startSec: 0, endSec: 1, edge: 'move' });
  });
});

describe('dragEdit — snapping the moving edge', () => {
  const item = { startSec: 2, endSec: 4 };
  const snap = { ...LIMITS, snapTargetsSec: [5], snapToleranceSec: 0.2 };
  it('end edge snaps to a target in reach', () => {
    expect(dragEdit(item, 'end', 0.9, snap).endSec).toBe(5);
  });
  it('move snaps whichever edge is nearer a target', () => {
    expect(dragEdit(item, 'move', 0.9, snap)).toEqual({ startSec: 3, endSec: 5, edge: 'move' });
  });
  it('no target in reach ⇒ the raw delta (on the grid)', () => {
    expect(dragEdit(item, 'end', 0.5, snap).endSec).toBe(4.5);
  });
});

describe('laneBoundaries', () => {
  it('neighbouring pairs in time order, whatever the input order', () => {
    const a = { id: 'a', startSec: 0, endSec: 2, label: 'A' };
    const b = { id: 'b', startSec: 2, endSec: 5, label: 'B' };
    const c = { id: 'c', startSec: 6, endSec: 8, label: 'C' };
    expect(laneBoundaries([c, a, b]).map(({ before, after }) => `${before.id}|${after.id}`)).toEqual(['a|b', 'b|c']);
  });
});
