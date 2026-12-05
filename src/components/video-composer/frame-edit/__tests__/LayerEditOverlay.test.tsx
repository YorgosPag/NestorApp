/**
 * @jest-environment jsdom
 *
 * ADR-957 §3.27 — the frame editor over the canvas: a click selects what it hits, a drag records ONE step, the
 * keyboard consumes only its own keys (Tab leaves at the end), a press while playing pauses, and typing in place keeps
 * every key away from the player and commits once (Esc keeps the text, never while composing).
 */

import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

import { installPointerEvents } from '@/test-utils/pointer-event';
import type { TimelineLayer } from '@/lib/media/video-composer';
import { chapter, scene, timeline } from '@/lib/media/video-composer/__tests__/timeline-fixtures';

import { useLayerEdits, type LayerEditsController } from '../../editor/use-layer-edits';
import { LayerEditOverlay } from '../LayerEditOverlay';

jest.mock('@/i18n/hooks/useTranslation', () => ({
  useTranslation: () =>
    jest.requireActual<typeof import('@/test-utils/i18n-mock')>('@/test-utils/i18n-mock').keyEchoTranslation(),
}));

const TEXT: TimelineLayer = {
  id: 't', kind: 'text', text: 'Γεια', fontSize: 0.05, fontWeight: 400, color: '#fff',
  align: 'start', verticalAlign: 'top', box: { x: 0.1, y: 0.1, w: 0.4, h: 0.2 },
};
const RECT: TimelineLayer = { id: 'r', kind: 'rect', fill: '#000', box: { x: 0.6, y: 0.6, w: 0.3, h: 0.3 } };
const TL = timeline([chapter('c', [scene('s', 2, [TEXT, RECT])])]);
const TEXT_KEY = 's/t';
const RECT_KEY = 's/r';

let edits: LayerEditsController;

function Harness({ playing = false, onPause = () => undefined, onParentKey }: {
  readonly playing?: boolean;
  readonly onPause?: () => void;
  readonly onParentKey?: (event: React.KeyboardEvent) => void;
}) {
  edits = useLayerEdits();
  return (
    <section onKeyDown={onParentKey}>
      <LayerEditOverlay timeline={TL} timeSec={0.5} playing={playing} onPause={onPause} platforms={[]}
        edits={edits} layerName={(on) => on.layer.id} />
    </section>
  );
}

const frameRoot = () => screen.getByRole('group');
/** A point of the frame in px of the mocked 100 × 100 box. */
const at = (x: number, y: number) => ({ clientX: x, clientY: y, pointerId: 1, button: 0 });
const captured = new Set<number>();

beforeAll(() => {
  installPointerEvents();
  jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, x: 0, y: 0, toJSON: () => ({}),
  } as DOMRect);
  Object.assign(HTMLElement.prototype, {
    setPointerCapture: (id: number) => captured.add(id),
    releasePointerCapture: (id: number) => captured.delete(id),
    hasPointerCapture: (id: number) => captured.has(id),
  });
});

describe('LayerEditOverlay', () => {
  it('Ε1 — a click selects the layer under it; a click on nothing deselects; a click records no step', () => {
    render(<Harness />);
    fireEvent.pointerDown(frameRoot(), at(20, 15));
    fireEvent.pointerUp(frameRoot(), at(20, 15));
    expect(edits.state.selectedKey).toBe(TEXT_KEY);
    fireEvent.pointerDown(frameRoot(), at(55, 45));
    expect(edits.state.selectedKey).toBeNull();
    expect(edits.state.history.past).toHaveLength(0);
  });

  it('Ε2 — a drag moves the layer’s own box and records ONE step at pointerup', () => {
    render(<Harness />);
    fireEvent.pointerDown(frameRoot(), at(20, 15));
    fireEvent.pointerMove(frameRoot(), { ...at(25, 15), ctrlKey: true });
    fireEvent.pointerMove(frameRoot(), { ...at(27, 15), ctrlKey: true });
    expect(edits.state.history.past).toHaveLength(0);
    fireEvent.pointerUp(frameRoot(), at(27, 15));
    expect(edits.state.history.past).toHaveLength(1);
    expect(edits.state.doc.edits[TEXT_KEY]?.box?.x).toBeCloseTo(0.17);
  });

  it('Ε3 — Esc during a drag cancels it: nothing recorded', () => {
    render(<Harness />);
    fireEvent.pointerDown(frameRoot(), at(20, 15));
    fireEvent.pointerMove(frameRoot(), { ...at(30, 15), ctrlKey: true });
    fireEvent.keyDown(frameRoot(), { key: 'Escape' });
    fireEvent.pointerUp(frameRoot(), at(30, 15));
    expect(edits.state.history.past).toHaveLength(0);
  });

  it('Ε4 — arrows nudge a selected layer (consumed); without a selection they stay the player’s', () => {
    const parent = jest.fn();
    render(<Harness onParentKey={(event) => parent(event.defaultPrevented)} />);
    fireEvent.keyDown(frameRoot(), { key: 'ArrowRight' });
    expect(parent).toHaveBeenLastCalledWith(false);
    act(() => edits.select(RECT_KEY));
    fireEvent.keyDown(frameRoot(), { key: 'ArrowRight' });
    expect(parent).toHaveBeenLastCalledWith(true);
    expect(edits.state.history.past).toHaveLength(1);
  });

  it('Ε5 — Tab walks the layers top-most first and LEAVES at the end (not consumed); Esc deselects', () => {
    const parent = jest.fn();
    render(<Harness onParentKey={(event) => parent(event.defaultPrevented)} />);
    fireEvent.keyDown(frameRoot(), { key: 'Tab' });
    expect(edits.state.selectedKey).toBe(RECT_KEY);
    fireEvent.keyDown(frameRoot(), { key: 'Tab' });
    expect(edits.state.selectedKey).toBe(TEXT_KEY);
    fireEvent.keyDown(frameRoot(), { key: 'Tab' });
    expect(parent).toHaveBeenLastCalledWith(false);
    expect(edits.state.selectedKey).toBeNull();
    act(() => edits.select(TEXT_KEY));
    fireEvent.keyDown(frameRoot(), { key: 'Escape' });
    expect(edits.state.selectedKey).toBeNull();
  });

  it('Ε5β — Esc in two stages: with a selection it is consumed (stops here), with nothing it goes on', () => {
    const parent = jest.fn();
    render(<Harness onParentKey={(event) => parent(event.key, event.defaultPrevented)} />);
    act(() => edits.select(RECT_KEY));
    fireEvent.keyDown(frameRoot(), { key: 'Escape' });
    expect(edits.state.selectedKey).toBeNull();
    expect(parent).not.toHaveBeenCalled();
    fireEvent.keyDown(frameRoot(), { key: 'Escape' });
    expect(parent).toHaveBeenCalledWith('Escape', false);
  });

  it('Ε6 — a press while playing pauses first', () => {
    const onPause = jest.fn();
    render(<Harness playing onPause={onPause} />);
    fireEvent.pointerDown(frameRoot(), at(20, 15));
    expect(onPause).toHaveBeenCalledTimes(1);
  });

  it('Ε7 — typing in place: keys never reach the player; Esc keeps the text as ONE step', () => {
    const parent = jest.fn();
    render(<Harness onParentKey={parent} />);
    fireEvent.doubleClick(frameRoot(), at(20, 15));
    const field = screen.getByRole('textbox');
    fireEvent.change(field, { target: { value: 'Καλημέρα' } });
    fireEvent.keyDown(field, { key: ' ' });
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(parent).not.toHaveBeenCalled();
    expect(edits.state.doc.edits[TEXT_KEY]?.text).toBe('Καλημέρα');
    expect(edits.state.history.past).toHaveLength(1);
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('Ε8 — no commit while an IME composition is open; unchanged text records nothing', () => {
    render(<Harness />);
    fireEvent.doubleClick(frameRoot(), at(20, 15));
    const field = screen.getByRole('textbox');
    fireEvent.keyDown(field, { key: 'Escape', isComposing: true });
    expect(screen.getByRole('textbox')).toBe(field);
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(edits.state.history.past).toHaveLength(0);
  });
});
