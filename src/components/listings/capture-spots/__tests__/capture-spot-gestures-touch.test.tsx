/**
 * ADR-897 §3.11 — **δεύτερο δάχτυλο ⇒ ήταν pinch, όχι τοποθέτηση** (Procreate · Figma). Η τοποθέτηση του πρώτου δαχτύλου
 * ξεκινά αμέσως (απόκριση χωρίς χρονόμετρο) και **αναιρείται ακριβώς** όταν ακουμπήσει δεύτερο. Πάτημα έξω από την εικόνα
 * (το περιθώριο του πλαισίου με ζουμ) δεν τοποθετεί τίποτα.
 */

import { act, renderHook } from '@testing-library/react';
import type { PointerEvent as ReactPointerEvent } from 'react';

import type { PhotoCaptureSpot } from '@/lib/listings/photo-capture-spot';

import { useCaptureSpotGestures } from '../use-capture-spot-gestures';

const IMAGE = { width: 1000, height: 500 };
const BEFORE: PhotoCaptureSpot = { floorplanFileId: 'plan', x: 0.1, y: 0.1, headingRad: 0, fovRad: 1 };

/** SVG με ταυτοτικό πίνακα οθόνης: pixel οθόνης = pixel εικόνας. */
function fakeSvg(): SVGSVGElement {
  const captured = new Set<number>();
  const identity = { inverse: () => identity };
  return {
    getScreenCTM: () => identity,
    setPointerCapture: (id: number) => captured.add(id),
    hasPointerCapture: (id: number) => captured.has(id),
    releasePointerCapture: (id: number) => captured.delete(id),
  } as unknown as SVGSVGElement;
}

function pointer(pointerId: number, clientX: number, clientY: number, pointerType = 'touch') {
  return {
    pointerId, clientX, clientY, pointerType, button: 0, stopPropagation: () => undefined,
    currentTarget: { hasPointerCapture: () => false, releasePointerCapture: () => undefined },
  } as unknown as ReactPointerEvent<SVGSVGElement>;
}

beforeAll(() => {
  class Point {
    constructor(readonly x: number, readonly y: number) {}
    matrixTransform() { return this; }
  }
  Object.defineProperty(globalThis, 'DOMPoint', { configurable: true, value: Point });
});

function setup() {
  const onChange = jest.fn();
  const svgRef = { current: fakeSvg() };
  const hook = renderHook(() => useCaptureSpotGestures({
    svgRef, image: IMAGE, floorplanId: 'plan', floorplanFrame: null, hasSelection: true, selected: BEFORE, onChange,
  }));
  return { onChange, gestures: () => hook.result.current };
}

describe('useCaptureSpotGestures — αφή και περιθώριο', () => {
  it('Τ1 — ένα δάχτυλο: τοποθέτηση αμέσως', () => {
    const { onChange, gestures } = setup();
    act(() => gestures().onSurfacePointerDown(pointer(1, 500, 250)));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ x: 0.5, y: 0.5 }));
  });

  it('Τ2 — δεύτερο δάχτυλο: η τοποθέτηση αναιρείται ακριβώς, και το πρώτο δάχτυλο δεν σύρει πια', () => {
    const { onChange, gestures } = setup();
    act(() => gestures().onSurfacePointerDown(pointer(1, 500, 250)));
    act(() => gestures().onSurfacePointerDown(pointer(2, 700, 250)));
    expect(onChange).toHaveBeenLastCalledWith(BEFORE);
    const calls = onChange.mock.calls.length;
    act(() => gestures().onPointerMove(pointer(1, 900, 400)));
    expect(onChange).toHaveBeenCalledTimes(calls);
  });

  it('Τ3 — ποντίκι: ένα δεύτερο «πάτημα» δεν είναι pinch (καμία αναίρεση)', () => {
    const { onChange, gestures } = setup();
    act(() => gestures().onSurfacePointerDown(pointer(1, 500, 250, 'mouse')));
    act(() => gestures().onSurfacePointerDown(pointer(2, 700, 250, 'mouse')));
    expect(onChange).not.toHaveBeenCalledWith(BEFORE);
  });

  it('Τ4 — πάτημα στο περιθώριο έξω από την εικόνα: καμία τοποθέτηση', () => {
    const { onChange, gestures } = setup();
    act(() => gestures().onSurfacePointerDown(pointer(1, 1200, 250, 'mouse')));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('Τ5 — άλλος δείκτης δεν κινεί την κίνηση που δεν του ανήκει', () => {
    const { onChange, gestures } = setup();
    act(() => gestures().onSurfacePointerDown(pointer(1, 500, 250, 'mouse')));
    const calls = onChange.mock.calls.length;
    act(() => gestures().onPointerMove(pointer(9, 100, 100, 'mouse')));
    expect(onChange).toHaveBeenCalledTimes(calls);
  });
});
