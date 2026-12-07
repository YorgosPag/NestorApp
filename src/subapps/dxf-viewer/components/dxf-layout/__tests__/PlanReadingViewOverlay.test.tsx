/**
 * ⚓ ADR-929 Φ5.3β — οι 8 λαβές του crop παίρνουν κέρσορα από τον ΕΝΑ τόπο «λαβή πυξίδας → κέρσορας»
 * (`resizeCursorFor`, `@/lib/cursor/resize-cursor`), όχι από δεύτερο πίνακα κλάσεων Tailwind στο overlay.
 *
 * Χρυσό: οι τιμές που έδινε ο παλιός πίνακας `HANDLE_CURSOR` (κλάσεις `cursor-*-resize`), με τη σειρά του `RECT_HANDLES`.
 * Η γεωμετρία ευθυγράμμισης αντικαθίσταται με απλή απεικόνιση (αγύριστη · γυρισμένη · κατοπτρισμένη): ο κέρσορας
 * ακολουθεί την ΙΔΙΑ προβολή που ζωγραφίζει τη λαβή, άρα το test ορίζει την προβολή και ρωτά τον κέρσορα.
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

type XY = { x: number; y: number };

/**
 * aligned px → σκηνή. Προεπιλογή: η αγύριστη εικόνα, δηλαδή μόνο η σύμβαση `cad-y-up` (y → −y), που το `worldToScreen`
 * γυρίζει πίσω ⇒ στην οθόνη η όψη φαίνεται όπως η εικόνα. Τα tests περιστροφής/κατοπτρισμού την αντικαθιστούν.
 */
const CAD_Y_UP = (p: XY): XY => ({ x: p.x, y: -p.y });
let mockAlignedToScene: (p: XY) => XY = CAD_Y_UP;

jest.mock('../../../systems/plan-recognition/plan-reading-view-geometry', () => {
  const actual = jest.requireActual('../../../systems/plan-recognition/plan-reading-view-geometry');
  const at = (x: number, y: number) => mockAlignedToScene({ x, y });
  return {
    ...actual,
    alignedPointToScene: (p: XY) => mockAlignedToScene(p),
    alignedRectToSceneQuad: (r: typeof MOCK_CROP) => [at(r.minX, r.minY), at(r.maxX, r.minY), at(r.maxX, r.maxY), at(r.minX, r.maxY)],
  };
});

/** nw · n · ne · e · se · s · sw · w — ό,τι έδινε ο παλιός `HANDLE_CURSOR`. */
const GOLDEN = ['nwse-resize', 'ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize', 'ew-resize'];

updateImmediateTransform({ scale: 1, offsetX: 0, offsetY: 0 });
const viewport = { width: 800, height: 600 } as unknown as Viewport;

/** Ο κέρσορας κάθε λαβής του crop, με τη σειρά του `RECT_HANDLES`· και καμία κλάση `cursor-*-resize`. */
function handleCursors(): string[] {
  const { container } = render(<PlanReadingViewOverlay viewport={viewport} />);
  return RECT_HANDLES.map((handle) => {
    const rect = container.querySelector<SVGRectElement>(`rect[data-handle="${handle}"]`);
    expect(rect).not.toBeNull();
    expect(rect?.getAttribute('class') ?? '').not.toMatch(/cursor-\S*resize/);
    return rect?.style.getPropertyValue('cursor') ?? '';
  });
}

afterEach(() => {
  mockAlignedToScene = CAD_Y_UP;
});

describe('PlanReadingViewOverlay — κέρσορες λαβών (ADR-929 Φ5.3β)', () => {
  it('αγύριστη εικόνα: κάθε λαβή του crop έχει τον κέρσορα του SSoT, ως τιμή CSS και όχι ως κλάση', () => {
    expect(handleCursors()).toEqual(GOLDEN);
  });

  it('εικόνα γυρισμένη 90° δεξιόστροφα στην οθόνη ⇒ ο κέρσορας ακολουθεί (n ⇒ ew · ne ⇒ nwse)', () => {
    // οθόνη (x, y) → (−y, x) δεξιόστροφα· σκηνή = οθόνη με y → −y.
    mockAlignedToScene = (p) => ({ x: -p.y, y: -p.x });
    expect(handleCursors()).toEqual(['nesw-resize', 'ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize', 'ns-resize']);
  });

  it('εικόνα κατοπτρισμένη στον x ⇒ οι διαγώνιοι αλλάζουν άξονα (ne ⇒ nwse), οι πλευρές όχι', () => {
    mockAlignedToScene = (p) => ({ x: -p.x, y: -p.y });
    expect(handleCursors()).toEqual(['nesw-resize', 'ns-resize', 'nwse-resize', 'ew-resize', 'nesw-resize', 'ns-resize', 'nwse-resize', 'ew-resize']);
  });
});
