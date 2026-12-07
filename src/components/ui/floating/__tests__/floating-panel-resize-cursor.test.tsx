/**
 * ADR-723 · ADR-957 §3.30 — ο κέρσορας των 8 λαβών της αιωρούμενης παλέτας έρχεται από το ΕΝΑ `resizeCursorFor`
 * (μέσω ref, `useElementCursor`), όχι από κλάση του token. Η παλέτα δεν γυρίζει ⇒ πάντα η εγγενής λέξη.
 *
 * Χρυσός **literal** πίνακας: σύγκριση με το ίδιο το `resizeCursorFor` θα ήταν ταυτολογία με τον κώδικα.
 */

import * as React from 'react';
import { render } from '@testing-library/react';

import { RESIZE_EDGES, type ResizeEdge } from '@/hooks/useResizable';

import { FloatingPanelResizeHandles } from '../FloatingPanelResizeHandles';

const EXPECTED_CURSOR: Readonly<Record<ResizeEdge, string>> = {
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  nw: 'nwse-resize',
  se: 'nwse-resize',
};

function renderHandles(): readonly HTMLElement[] {
  const { container } = render(<FloatingPanelResizeHandles onStartResize={jest.fn()} />);
  return Array.from(container.querySelectorAll<HTMLElement>('[data-resize-edge]'));
}

describe('FloatingPanelResizeHandles — ο κέρσορας από το ΕΝΑ resizeCursorFor', () => {
  it.each(RESIZE_EDGES.map((edge) => [edge]))('%s ⇒ η εγγενής λέξη του χρυσού πίνακα', (edge: ResizeEdge) => {
    const handle = renderHandles().find((el) => el.dataset.resizeEdge === edge);
    expect(handle?.style.getPropertyValue('cursor')).toBe(EXPECTED_CURSOR[edge]);
  });

  it('καμία κλάση cursor-* στις 8 λαβές: ο κέρσορας δεν ζει στο token', () => {
    const handles = renderHandles();
    expect(handles).toHaveLength(8);
    const withCursorClass = handles.filter((el) => /(^|\s)cursor-/.test(el.className));
    expect(withCursorClass.map((el) => el.dataset.resizeEdge)).toEqual([]);
  });
});
