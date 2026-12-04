/**
 * ADR-957 §3.20 (δ) — the properties panel has ONE placement: a panel on wide screens, a bottom sheet on narrow ones,
 * never both (two mounted copies = two tab bars, two Alt+2 targets, two export panels on one job).
 */

import { inspectorMountedIn, inspectorPlacement, type InspectorPlacement } from '../video-editor-placement';

const MOUNTING_POINTS: readonly InspectorPlacement[] = ['panel', 'sheet'];

describe('inspectorPlacement', () => {
  it('wide → panel · narrow → sheet', () => {
    expect(inspectorPlacement(false)).toBe('panel');
    expect(inspectorPlacement(true)).toBe('sheet');
  });

  it.each([false, true])('never two placements (narrow = %s): exactly one mounting point owns the inspector', (narrow) => {
    const placement = inspectorPlacement(narrow);
    const owners = MOUNTING_POINTS.filter((where) => inspectorMountedIn(placement, where));
    expect(owners).toEqual([placement]);
  });
});
