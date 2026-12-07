/**
 * ⚓ ADR-929 Φ5.3β — οι 8 λαβές του crop παίρνουν κέρσορα από τον ΕΝΑ τόπο «λαβή πυξίδας → κέρσορας»
 * (`resizeCursorFor`, `@/lib/cursor/resize-cursor`), όχι από δεύτερο πίνακα κλάσεων Tailwind στο overlay.
 *
 * Χρυσό: οι τιμές που έδινε ο παλιός πίνακας `HANDLE_CURSOR` (κλάσεις `cursor-*-resize`), με τη σειρά του `RECT_HANDLES`.
 * Η γεωμετρία ευθυγράμμισης αντικαθίσταται με ταυτοτική (το test ρωτά τον κέρσορα, όχι την προβολή).
 */

import React from 'react';
import { render } from '@testing-library/react';
import type { Viewport } from '../../../rendering/types/Types';
import { updateImmediateTransform } from '../../../systems/cursor/ImmediateTransformStore';
import { RECT_HANDLES } from '../../../bim/plan-recognition/reading/plan-reading-view-edit';
import { PlanReadingViewOverlay } from '../PlanReadingViewOverlay';

const MOCK_CROP = { minX: 10, minY: 20, maxX: 50, maxY: 60 };

jest.mock('../../../systems/plan-recognition/plan-recognition-store', () => ({
  usePlanRecognitionState: () => ({
    run: { floorId: 'f1', alignment: { image: { width: 100, height: 100 } } },
    review: { view: { crop: MOCK_CROP, redacted: [] }, tool: 'select', send: { status: 'idle' } },
  }),
}));

jest.mock('../../../floorplan-background/stores/floorplanBackgroundStore', () => ({
  useFloorplanBackgroundStore: (select: (s: unknown) => unknown) => select({ floors: { f1: { background: {} } } }),
}));

jest.mock('../../../systems/plan-recognition/plan-recognition-session', () => ({
  planRecognitionSession: { review: { edit: jest.fn(), setTool: jest.fn() } },
}));

jest.mock('../use-plan-reading-view-gesture', () => ({
  usePlanReadingViewGesture: () => ({ gesture: null, beginMove: jest.fn(), beginResize: jest.fn(), beginDraw: jest.fn() }),
}));

jest.mock('../../../systems/plan-recognition/plan-reading-view-geometry', () => {
  const actual = jest.requireActual('../../../systems/plan-recognition/plan-reading-view-geometry');
  return {
    ...actual,
    alignedPointToScene: (p: { x: number; y: number }) => p,
    alignedRectToSceneQuad: (r: typeof MOCK_CROP) => [
      { x: r.minX, y: r.minY }, { x: r.maxX, y: r.minY }, { x: r.maxX, y: r.maxY }, { x: r.minX, y: r.maxY },
    ],
  };
});

/** nw · n · ne · e · se · s · sw · w — ό,τι έδινε ο παλιός `HANDLE_CURSOR`. */
const GOLDEN = ['nwse-resize', 'ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize', 'ew-resize'];

updateImmediateTransform({ scale: 1, offsetX: 0, offsetY: 0 });
const viewport = { width: 800, height: 600 } as unknown as Viewport;

describe('PlanReadingViewOverlay — κέρσορες λαβών (ADR-929 Φ5.3β)', () => {
  it('κάθε λαβή του crop έχει τον κέρσορα του SSoT, ως τιμή CSS και όχι ως κλάση', () => {
    const { container } = render(<PlanReadingViewOverlay viewport={viewport} />);
    RECT_HANDLES.forEach((handle, i) => {
      const rect = container.querySelector<SVGRectElement>(`rect[data-handle="${handle}"]`);
      expect(rect).not.toBeNull();
      expect({ handle, cursor: rect?.style.getPropertyValue('cursor') }).toEqual({ handle, cursor: GOLDEN[i] });
      expect(rect?.getAttribute('class') ?? '').not.toMatch(/cursor-\S*resize/);
    });
  });
});
