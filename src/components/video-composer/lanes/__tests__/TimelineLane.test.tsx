/**
 * @jest-environment jsdom
 *
 * ADR-957 §3.21 — the lane shell: boxes are buttons placed ONLY by their times, the keyboard edits by frame / second /
 * edge and speaks every edit, boundary controls sit between neighbours (outside the boxes), a lane without
 * `onItemChange` only selects.
 */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import { TimelineLane } from '../TimelineLane';
import type { TimelineLaneItem } from '../timeline-lane-geometry';
import { installPointerEvents } from '@/test-utils/pointer-event';

jest.mock('@/i18n/hooks/useTranslation', () => ({
  useTranslation: () =>
    jest.requireActual<typeof import('@/test-utils/i18n-mock')>('@/test-utils/i18n-mock').keyEchoTranslation(),
}));

const ITEMS: readonly TimelineLaneItem[] = [
  { id: 'a', startSec: 0, endSec: 2, label: 'A' },
  { id: 'b', startSec: 2, endSec: 5, label: 'B' },
  { id: 'c', startSec: 6, endSec: 10, label: 'C' },
];

function renderLane(props: Partial<React.ComponentProps<typeof TimelineLane>> = {}) {
  return render(<TimelineLane id="scenes" label="Σκηνές" durationSec={10} fps={30} items={ITEMS} {...props} />);
}

function box(index: number): HTMLButtonElement {
  return screen.getAllByRole('button')[index] as HTMLButtonElement;
}

const captured = new Set<number>();

beforeAll(() => {
  installPointerEvents(); // PointerEvent (button · clientX · pointerId) — the capture is tracked below
  // jsdom: no layout and no pointer capture. A lane 1000 px wide ⇒ 100 px per second on a 10 s lane.
  jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 0, top: 0, width: 1000, height: 36, right: 1000, bottom: 36, x: 0, y: 0, toJSON: () => ({}),
  } as DOMRect);
  Object.assign(HTMLElement.prototype, {
    setPointerCapture: (id: number) => captured.add(id),
    releasePointerCapture: (id: number) => captured.delete(id),
    hasPointerCapture: (id: number) => captured.has(id),
  });
});

describe('TimelineLane', () => {
  it('Λ1 — boxes are buttons in a list, placed by their times (gaps stay gaps)', () => {
    renderLane();
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[1]?.style.left).toBe('20%');
    expect(items[1]?.style.width).toBe('30%');
    expect(items[2]?.style.left).toBe('60%');
  });

  it('Λ2 — a read-only lane selects on click and ignores editing keys', () => {
    const onSelect = jest.fn();
    renderLane({ onSelect, selectedId: 'b' });
    expect(box(1).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(box(0));
    expect(onSelect).toHaveBeenCalledWith(ITEMS[0]);
    expect(fireEvent.keyDown(box(0), { key: 'ArrowRight' })).toBe(true);
  });

  it('Λ3 — ← → nudge one frame, Shift one second, and every edit is spoken', () => {
    const onItemChange = jest.fn();
    renderLane({ onItemChange });
    fireEvent.keyDown(box(1), { key: 'ArrowRight' });
    expect(onItemChange).toHaveBeenLastCalledWith(ITEMS[1], { startSec: expect.closeTo(2 + 1 / 30), endSec: expect.closeTo(5 + 1 / 30), edge: 'move' });
    fireEvent.keyDown(box(1), { key: 'ArrowLeft', shiftKey: true });
    expect(onItemChange).toHaveBeenLastCalledWith(ITEMS[1], { startSec: 1, endSec: 4, edge: 'move' });
    expect(screen.getByRole('status').textContent).toBe('media.lanes.announce.change');
  });

  it('Λ4 — [ and ] pick an edge, Esc the whole box; the picked edge is what moves', () => {
    const onItemChange = jest.fn();
    renderLane({ onItemChange });
    fireEvent.keyDown(box(2), { key: ']' });
    expect(screen.getByRole('status').textContent).toBe('media.lanes.announce.edge.end');
    expect(box(2).dataset.edge).toBe('end');
    fireEvent.keyDown(box(2), { key: 'ArrowLeft', shiftKey: true });
    expect(onItemChange).toHaveBeenLastCalledWith(ITEMS[2], { startSec: 6, endSec: 9, edge: 'end' });
    fireEvent.keyDown(box(2), { key: 'Escape' });
    expect(box(2).dataset.edge).toBe('move');
  });

  it('Λ5 — at the end of the lane a nudge right proposes nothing', () => {
    const onItemChange = jest.fn();
    renderLane({ onItemChange });
    fireEvent.keyDown(box(2), { key: 'ArrowRight' });
    expect(onItemChange).not.toHaveBeenCalled();
  });

  it('Λ6 — a boundary control between each pair of neighbours, outside the boxes, at the cut', () => {
    renderLane({ renderBoundary: ({ before, after }) => <span data-testid={`boundary-${before.id}-${after.id}`} /> });
    const ab = screen.getByTestId('boundary-a-b');
    expect(ab.closest('button')).toBeNull();
    expect(ab.parentElement?.style.left).toBe('20%');
    expect(screen.getByTestId('boundary-b-c').parentElement?.style.left).toBe('60%');
  });

  it('Λ7 — a pointer drag moves the box by its distance from the PRESS, an edge handle trims, and the capture is released', () => {
    const onItemChange = jest.fn();
    renderLane({ onItemChange });
    fireEvent.pointerDown(box(1), { pointerId: 1, button: 0, clientX: 300 });
    fireEvent.pointerMove(box(1), { pointerId: 1, clientX: 350 });
    expect(onItemChange).toHaveBeenLastCalledWith(ITEMS[1], { startSec: expect.closeTo(2.5), endSec: expect.closeTo(5.5), edge: 'move' });
    fireEvent.pointerUp(box(1), { pointerId: 1 });
    expect(captured.size).toBe(0);
    const endHandle = box(1).querySelector('[data-lane-edge="end"]') as HTMLElement;
    fireEvent.pointerDown(endHandle, { pointerId: 2, button: 0, clientX: 500 });
    fireEvent.pointerMove(box(1), { pointerId: 2, clientX: 450 });
    expect(onItemChange).toHaveBeenLastCalledWith(ITEMS[1], { startSec: 2, endSec: expect.closeTo(4.5), edge: 'end' });
    fireEvent.pointerCancel(box(1), { pointerId: 2 });
    expect(captured.size).toBe(0);
  });
});
