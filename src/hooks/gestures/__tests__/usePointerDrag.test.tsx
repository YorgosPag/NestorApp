/**
 * `usePointerDrag` — η ΜΙΑ υλοποίηση συρσίματος με capture: διαφορά από το σημείο πατήματος, κύριο κουμπί μόνο,
 * ξένο pointerId αγνοείται, τέλος = commit (up) ή cancel (pointercancel · lostpointercapture · cancel() · αποπροσάρτηση).
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { useImperativeHandle, forwardRef } from 'react';

import { usePointerDrag, type PointerDrag, type PointerDragDelta, type PointerDragOutcome } from '../usePointerDrag';
import { installPointerEvents } from '@/test-utils/pointer-event';

interface Log {
  starts: string[];
  moves: PointerDragDelta[];
  ends: PointerDragOutcome[];
}

const Draggable = forwardRef<PointerDrag<string>, { readonly log: Log; readonly refuse?: boolean }>(function Draggable({ log, refuse }, ref) {
  const drag = usePointerDrag<{ readonly arg: string }, string>({
    onStart: (_event, arg) => {
      if (refuse) return null;
      log.starts.push(arg);
      return { arg };
    },
    onMove: (_ctx, delta) => log.moves.push(delta),
    onEnd: (_ctx, outcome) => log.ends.push(outcome),
  });
  useImperativeHandle(ref, () => drag, [drag]);
  return <span data-testid="target" onPointerDown={(event) => drag.begin(event, 'box-1')} {...drag.handlers} />;
});

const captured = new Set<number>();

beforeAll(() => {
  installPointerEvents(); // PointerEvent (button · clientX · pointerId) — the capture is tracked below
  // jsdom δεν υλοποιεί pointer capture.
  Object.assign(HTMLElement.prototype, {
    setPointerCapture: (id: number) => captured.add(id),
    releasePointerCapture: (id: number) => captured.delete(id),
    hasPointerCapture: (id: number) => captured.has(id),
  });
});

beforeEach(() => captured.clear());

const newLog = (): Log => ({ starts: [], moves: [], ends: [] });
const target = () => screen.getByTestId('target');
const press = (init: { clientX?: number; clientY?: number; pointerId?: number; button?: number } = {}) =>
  fireEvent.pointerDown(target(), { pointerId: 1, button: 0, clientX: 10, clientY: 20, ...init });

describe('usePointerDrag', () => {
  it('press → capture → delta FROM THE PRESS → up = commit, capture released', () => {
    const log = newLog();
    render(<Draggable log={log} />);
    press();
    expect(log.starts).toEqual(['box-1']);
    expect(captured.has(1)).toBe(true);
    fireEvent.pointerMove(target(), { pointerId: 1, clientX: 15, clientY: 20 });
    fireEvent.pointerMove(target(), { pointerId: 1, clientX: 30, clientY: 5 });
    expect(log.moves).toEqual([{ dx: 5, dy: 0 }, { dx: 20, dy: -15 }]);
    fireEvent.pointerUp(target(), { pointerId: 1 });
    expect(log.ends).toEqual(['commit']);
    expect(captured.has(1)).toBe(false);
  });

  it('only the primary button; onStart → null ⇒ no drag and no capture', () => {
    const log = newLog();
    const { rerender } = render(<Draggable log={log} />);
    press({ button: 2 });
    expect(log.starts).toEqual([]);
    rerender(<Draggable log={log} refuse />);
    press();
    expect(captured.size).toBe(0);
    fireEvent.pointerMove(target(), { pointerId: 1, clientX: 50 });
    expect(log.moves).toEqual([]);
  });

  it('a foreign pointer (second finger) is ignored', () => {
    const log = newLog();
    render(<Draggable log={log} />);
    press();
    fireEvent.pointerMove(target(), { pointerId: 2, clientX: 99 });
    fireEvent.pointerUp(target(), { pointerId: 2 });
    expect(log.moves).toEqual([]);
    expect(log.ends).toEqual([]);
  });

  it('pointercancel and lostpointercapture end as CANCEL — no drag stays open', () => {
    const log = newLog();
    render(<Draggable log={log} />);
    press();
    fireEvent.pointerCancel(target(), { pointerId: 1 });
    press();
    fireEvent.lostPointerCapture(target(), { pointerId: 1 });
    fireEvent.pointerMove(target(), { pointerId: 1, clientX: 40 });
    expect(log.ends).toEqual(['cancel', 'cancel']);
    expect(log.moves).toEqual([]);
  });

  it('cancel() (Esc during a drag) and unmount end as cancel; isDragging follows', () => {
    const log = newLog();
    const ref = { current: null as PointerDrag<string> | null };
    const { unmount } = render(<Draggable log={log} ref={ref} />);
    press();
    expect(ref.current?.isDragging()).toBe(true);
    ref.current?.cancel();
    expect(ref.current?.isDragging()).toBe(false);
    press();
    unmount();
    expect(log.ends).toEqual(['cancel', 'cancel']);
  });
});
