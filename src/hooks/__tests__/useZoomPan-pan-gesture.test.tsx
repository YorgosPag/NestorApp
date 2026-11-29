/**
 * ADR-897 §3.11 — `useZoomPan` σε **επεξεργαστή**: `panGesture: 'auxiliary'` (το αριστερό ανήκει στο εργαλείο),
 * `centerOn` («ζουμ στην επιλογή») και `animate: false`. Η προεπιλογή (`primary`) μένει ΑΚΡΙΒΩΣ η ίδια — την καρφώνει
 * το `useZoomPan.test.tsx`.
 */

import { act, renderHook } from '@testing-library/react';
import type { MouseEvent as ReactMouseEvent, TouchEvent } from 'react';

import { useZoomPan, type ZoomPanSettings } from '../useZoomPan';

const useEditor = (settings: ZoomPanSettings = {}) =>
  useZoomPan({ maxZoom: 32, zoomFactor: 1.5, ...settings, contentKey: null, panGesture: 'auxiliary' });

function mouse(button: number, clientX = 0, clientY = 0): ReactMouseEvent {
  return { button, clientX, clientY, preventDefault: () => undefined } as unknown as ReactMouseEvent;
}

function touches(...points: ReadonlyArray<readonly [number, number]>): TouchEvent {
  return { touches: points.map(([clientX, clientY]) => ({ clientX, clientY })), preventDefault: () => undefined } as unknown as TouchEvent;
}

function drag(to: readonly [number, number]) {
  act(() => { window.dispatchEvent(new MouseEvent('mousemove', { clientX: to[0], clientY: to[1] })); });
  act(() => { window.dispatchEvent(new MouseEvent('mouseup')); });
}

function space(type: 'keydown' | 'keyup') {
  act(() => { window.dispatchEvent(new KeyboardEvent(type, { code: 'Space', key: ' ', cancelable: true })); });
}

describe('useZoomPan — χειρονομία επεξεργαστή (auxiliary)', () => {
  it('Χ1 — αριστερό σύρσιμο ΔΕΝ μετακινεί (ανήκει στην τοποθέτηση)', () => {
    const { result } = renderHook(() => useEditor());
    act(() => result.current.handlers.onMouseDown(mouse(0)));
    expect(result.current.isPanning).toBe(false);
    drag([80, 40]);
    expect(result.current.panOffset).toEqual({ x: 0, y: 0 });
  });

  it('Χ2 — μεσαίο πλήκτρο μετακινεί (Revit · ArchiCAD · AutoCAD)', () => {
    const { result } = renderHook(() => useEditor());
    act(() => result.current.handlers.onMouseDown(mouse(1, 10, 10)));
    expect(result.current.isPanning).toBe(true);
    drag([60, 30]);
    expect(result.current.panOffset).toEqual({ x: 50, y: 20 });
  });

  it('Χ3 — Space + αριστερό μετακινεί· το Space οπλίζει το χέρι και το αφήνει', () => {
    const { result } = renderHook(() => useEditor());
    expect(result.current.cursorClass).toBe('');
    space('keydown');
    expect(result.current.panArmed).toBe(true);
    expect(result.current.cursorClass).toBe('cursor-grab');
    act(() => result.current.handlers.onMouseDown(mouse(0, 0, 0)));
    drag([30, -20]);
    expect(result.current.panOffset).toEqual({ x: 30, y: -20 });
    space('keyup');
    expect(result.current.panArmed).toBe(false);
  });

  it('Χ4 — το Space σε πεδίο κειμένου μένει στο πεδίο', () => {
    const { result } = renderHook(() => useEditor());
    const input = document.createElement('input');
    document.body.appendChild(input);
    act(() => { input.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true })); });
    expect(result.current.panArmed).toBe(false);
    input.remove();
  });

  it('Χ5 — αφή: ένα δάχτυλο ΔΕΝ μετακινεί, δύο κάνουν pinch', () => {
    const { result } = renderHook(() => useEditor());
    act(() => result.current.handlers.onTouchStart(touches([10, 10])));
    act(() => result.current.handlers.onTouchMove(touches([90, 90])));
    expect(result.current.panOffset).toEqual({ x: 0, y: 0 });
    act(() => result.current.handlers.onTouchEnd(touches()));
    act(() => result.current.handlers.onTouchStart(touches([0, 0], [100, 0])));
    act(() => result.current.handlers.onTouchMove(touches([0, 0], [200, 0])));
    expect(result.current.zoom).toBeCloseTo(2);
  });

  it('Χ6 — «primary» (θεατές) αγνοεί το Space: κανένα όπλισμα, αριστερό = μετακίνηση όπως πριν', () => {
    const { result } = renderHook(() => useZoomPan({ contentKey: null }));
    space('keydown');
    expect(result.current.panArmed).toBe(false);
    act(() => result.current.handlers.onMouseDown(mouse(0, 0, 0)));
    expect(result.current.isPanning).toBe(true);
    drag([5, 5]);
    space('keyup');
  });
});

describe('useZoomPan — centerOn («ζουμ στην επιλογή»)', () => {
  function withBox() {
    const hook = renderHook(() => useEditor());
    const el = document.createElement('figure');
    el.getBoundingClientRect = () => new DOMRect(0, 0, 400, 200);
    act(() => hook.result.current.containerRef(el));
    return hook;
  }

  it('Κ1 — το σημείο έρχεται ΑΚΡΙΒΩΣ στο κέντρο, στο ζητούμενο ζουμ', () => {
    const { result } = withBox();
    // Σημείο 100 px δεξιά και 50 πάνω από το κέντρο (200, 100), όψη ουδέτερη.
    act(() => result.current.centerOn(300, 50, 4));
    expect(result.current.zoom).toBe(4);
    // Στο ζουμ 4 το σημείο απέχει 4·(100, −50) από το κέντρο του περιεχομένου ⇒ pan = −(400, −200).
    expect(result.current.panOffset.x).toBeCloseTo(-400);
    expect(result.current.panOffset.y).toBeCloseTo(200);
  });

  it('Κ2 — με ήδη μετατοπισμένη όψη ο ΙΔΙΟΣ τύπος (όχι υπόθεση ουδέτερης όψης)', () => {
    const { result } = withBox();
    act(() => result.current.centerOn(300, 50, 2)); // pan = (−200, 100)
    // Το ίδιο σημείο του περιεχομένου βρίσκεται τώρα στο κέντρο (200, 100)· ξανά «στο κέντρο» στο 4 ⇒ απλώς κλίμακα.
    act(() => result.current.centerOn(200, 100, 4));
    expect(result.current.panOffset.x).toBeCloseTo(-400);
    expect(result.current.panOffset.y).toBeCloseTo(200);
  });

  it('Κ3 — το ζουμ κόβεται στα όρια', () => {
    const { result } = withBox();
    act(() => result.current.centerOn(200, 100, 1000));
    expect(result.current.zoom).toBe(32);
  });
});

describe('useZoomPan — animate', () => {
  it('Α1 — `animate: false` ⇒ καμία μετάβαση, ούτε στα κουμπιά', () => {
    const { result } = renderHook(() => useEditor({ animate: false }));
    const content = document.createElement('img');
    act(() => result.current.contentRef(content));
    act(() => result.current.zoomIn());
    expect(content.style.transition).toBe('none');
  });

  it('Α2 — προεπιλογή: ομαλή μετάβαση στα κουμπιά (αμετάβλητο)', () => {
    const { result } = renderHook(() => useZoomPan({ contentKey: null }));
    const content = document.createElement('img');
    act(() => result.current.contentRef(content));
    act(() => result.current.zoomIn());
    expect(content.style.transition).toBe('transform 0.15s ease-out');
  });
});
