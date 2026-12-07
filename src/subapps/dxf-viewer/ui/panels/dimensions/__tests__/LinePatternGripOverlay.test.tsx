/**
 * ⚓ ADR-642 Φ6-A (§6.7) — οι 8 λαβές του πλαισίου παίρνουν κέρσορα από τον ΕΝΑ τόπο «λαβή πυξίδας → κέρσορας»
 * (`resizeCursorFor`), όχι από δεύτερο πίνακα στο overlay, και χωρίς inline `style={{…}}` (N.3).
 *
 * Χρυσό: οι τιμές του παλιού `CURSOR_BY_ID`, με τη σειρά του `layoutHandles` (= `HANDLE_IDS`).
 */

import React from 'react';
import { fireEvent, render } from '@testing-library/react';
import { LinePatternGripOverlay } from '../LinePatternGripOverlay';

/** tl · tm · tr · ml · mr · bl · bm · br — ό,τι έδινε ο παλιός `CURSOR_BY_ID`. */
const GOLDEN = ['nwse-resize', 'ns-resize', 'nesw-resize', 'ew-resize', 'ew-resize', 'nesw-resize', 'ns-resize', 'nwse-resize'];

const LABELS = { title: 'grips', spread: 'spread', length: 'length', corner: 'corner' };

class StubResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

describe('LinePatternGripOverlay — κέρσορες λαβών (ADR-642 Φ6-A)', () => {
  const originalObserver = globalThis.ResizeObserver;

  beforeEach(() => {
    globalThis.ResizeObserver = StubResizeObserver as unknown as typeof ResizeObserver;
    const box = { x: 0, y: 0, top: 0, left: 0, width: 200, height: 40, right: 200, bottom: 40 };
    jest.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ ...box, toJSON: () => box });
  });

  afterEach(() => {
    globalThis.ResizeObserver = originalObserver;
    jest.restoreAllMocks();
  });

  it('κάθε λαβή έχει τον κέρσορα του SSoT και κανένα άλλο inline στυλ', () => {
    const { container } = render(<LinePatternGripOverlay layers={[]} onLayersChange={jest.fn()} labels={LABELS} />);
    const grips = Array.from(container.querySelectorAll<SVGRectElement>('rect[role="slider"]'));
    expect(grips.map((g) => g.style.getPropertyValue('cursor'))).toEqual(GOLDEN);
    grips.forEach((g) => expect(g.style.length).toBe(1));
  });

  it('πλήκτρα: το βέλος κάνει ένα βήμα (και καταναλώνεται)· άλλο πλήκτρο περνά αθόρυβα', () => {
    const onLayersChange = jest.fn();
    const { container } = render(<LinePatternGripOverlay layers={[]} onLayersChange={onLayersChange} labels={LABELS} />);
    const grip = container.querySelector<SVGRectElement>('rect[role="slider"]');
    expect(grip).not.toBeNull();
    if (!grip) return;
    expect(fireEvent.keyDown(grip, { key: 'a' })).toBe(true);
    expect(onLayersChange).not.toHaveBeenCalled();
    expect(fireEvent.keyDown(grip, { key: 'ArrowUp' })).toBe(false);
    expect(onLayersChange).toHaveBeenCalledTimes(1);
  });
});
