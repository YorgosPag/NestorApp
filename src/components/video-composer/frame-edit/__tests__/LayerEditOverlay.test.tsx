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
import { frameAspect, type TimelineLayer } from '@/lib/media/video-composer';
import { chapter, scene, timeline } from '@/lib/media/video-composer/__tests__/timeline-fixtures';

import { useLayerEdits, type LayerEditsController } from '../../editor/use-layer-edits';
import { LayerEditOverlay } from '../LayerEditOverlay';

// Key echo, plus the values when there are any — so an announcement's numbers (the angle, ADR-957 §3.30) are assertable.
jest.mock('@/i18n/hooks/useTranslation', () => ({
  useTranslation: () => ({
    ...jest.requireActual<typeof import('@/test-utils/i18n-mock')>('@/test-utils/i18n-mock').keyEchoTranslation(),
    t: (key: string, values?: Readonly<Record<string, unknown>>) => (values ? `${key} ${JSON.stringify(values)}` : key),
  }),
}));

const TEXT: TimelineLayer = {
  id: 't', kind: 'text', text: 'Γεια', fontSize: 0.05, fontWeight: 400, color: '#fff',
  align: 'start', verticalAlign: 'top', box: { x: 0.1, y: 0.1, w: 0.4, h: 0.2 },
};
const RECT: TimelineLayer = { id: 'r', kind: 'rect', fill: '#000', box: { x: 0.6, y: 0.6, w: 0.3, h: 0.3 } };
const TL = timeline([chapter('c', [scene('s', 2, [TEXT, RECT])])]);
const TEXT_KEY = 's/t';
const RECT_KEY = 's/r';
/** A layer turned 30° clockwise (ADR-957 §3.30). */
const TURNED: TimelineLayer = { id: 'q', kind: 'rect', fill: '#000', box: { x: 0.3, y: 0.3, w: 0.4, h: 0.2 }, rotation: 30 };
const TURNED_TL = timeline([chapter('c', [scene('s', 2, [TURNED])])]);
const TURNED_KEY = 's/q';

let edits: LayerEditsController;

function Harness({ playing = false, onPause = () => undefined, onParentKey, tl = TL }: {
  readonly playing?: boolean;
  readonly onPause?: () => void;
  readonly onParentKey?: (event: React.KeyboardEvent) => void;
  readonly tl?: typeof TL;
}) {
  edits = useLayerEdits();
  return (
    <section onKeyDown={onParentKey}>
      <LayerEditOverlay timeline={tl} timeSec={0.5} playing={playing} onPause={onPause} platforms={[]}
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
  // A turned handle rasterizes its cursor (ADR-957 §3.30): jsdom has no 2D context, so say so quietly — the cursor falls
  // back to its native keyword (Ε13 mocks the canvas where the PNG itself is asserted).
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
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
    expect(edits.history.past).toHaveLength(0);
  });

  it('Ε2 — a drag moves the layer’s own box and records ONE step at pointerup', () => {
    render(<Harness />);
    fireEvent.pointerDown(frameRoot(), at(20, 15));
    fireEvent.pointerMove(frameRoot(), { ...at(25, 15), ctrlKey: true });
    fireEvent.pointerMove(frameRoot(), { ...at(27, 15), ctrlKey: true });
    expect(edits.history.past).toHaveLength(0);
    fireEvent.pointerUp(frameRoot(), at(27, 15));
    expect(edits.history.past).toHaveLength(1);
    expect(edits.state.doc.edits[TEXT_KEY]?.box?.x).toBeCloseTo(0.17);
  });

  it('Ε3 — Esc during a drag cancels it: nothing recorded', () => {
    render(<Harness />);
    fireEvent.pointerDown(frameRoot(), at(20, 15));
    fireEvent.pointerMove(frameRoot(), { ...at(30, 15), ctrlKey: true });
    fireEvent.keyDown(frameRoot(), { key: 'Escape' });
    fireEvent.pointerUp(frameRoot(), at(30, 15));
    expect(edits.history.past).toHaveLength(0);
  });

  it('Ε4 — arrows nudge a selected layer (consumed); without a selection they stay the player’s', () => {
    const parent = jest.fn();
    render(<Harness onParentKey={(event) => parent(event.defaultPrevented)} />);
    fireEvent.keyDown(frameRoot(), { key: 'ArrowRight' });
    expect(parent).toHaveBeenLastCalledWith(false);
    act(() => edits.select(RECT_KEY));
    fireEvent.keyDown(frameRoot(), { key: 'ArrowRight' });
    expect(parent).toHaveBeenLastCalledWith(true);
    expect(edits.history.past).toHaveLength(1);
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
    expect(edits.history.past).toHaveLength(1);
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('Ε9 — the turn handle: the canvas draft follows the pointer, pointerup records ONE step and clears it', () => {
    const { container } = render(<Harness />);
    act(() => edits.select(RECT_KEY));
    const handle = container.querySelector<HTMLElement>('[data-frame-turn-handle]');
    if (!handle) throw new Error('no turn handle');
    // RECT's centre is (75, 75) px of the mocked 100 × 100 box. Angles are measured in the SQUARE space of the
    // frame (x · aspect — `rotated-box`), so on this 9:16 timeline «up → up-right» is atan(20·aspect / 20).
    const aspect = frameAspect(TL);
    const deg = (dx: number, dy: number) => (Math.atan2(dx * aspect, dy) * 180) / Math.PI;
    fireEvent.pointerDown(handle, at(75, 55));
    fireEvent.pointerMove(frameRoot(), at(95, 55));
    expect(edits.draft?.key).toBe(RECT_KEY);
    expect(edits.draft?.patch.rotation).toBeCloseTo(deg(20, 20), 9);
    expect(edits.history.past).toHaveLength(0);
    expect(edits.state.doc.edits[RECT_KEY]).toBeUndefined();
    fireEvent.pointerMove(frameRoot(), at(95, 57));
    fireEvent.pointerUp(frameRoot(), at(95, 57));
    expect(edits.draft).toBeNull();
    expect(edits.history.past).toHaveLength(1);
    // The LAST pointer position, (20, −18) px from the centre — far from 0/90, so the magnet is off.
    expect(edits.state.doc.edits[RECT_KEY]?.rotation).toBeCloseTo(deg(20, 18), 9);
  });

  it('Ε9β — the press itself turns nothing: a press and release without a move records no step', () => {
    const { container } = render(<Harness />);
    act(() => edits.select(RECT_KEY));
    const handle = container.querySelector<HTMLElement>('[data-frame-turn-handle]');
    if (!handle) throw new Error('no turn handle');
    fireEvent.pointerDown(handle, at(75, 55));
    fireEvent.pointerUp(frameRoot(), at(75, 55));
    expect(edits.draft).toBeNull();
    expect(edits.history.past).toHaveLength(0);
  });

  it('Ε10 — Esc during a turn: the draft is cleared, nothing recorded', () => {
    const { container } = render(<Harness />);
    act(() => edits.select(RECT_KEY));
    const handle = container.querySelector<HTMLElement>('[data-frame-turn-handle]');
    if (!handle) throw new Error('no turn handle');
    fireEvent.pointerDown(handle, at(75, 55));
    fireEvent.pointerMove(frameRoot(), at(95, 55));
    expect(edits.draft).not.toBeNull();
    fireEvent.keyDown(frameRoot(), { key: 'Escape' });
    expect(edits.draft).toBeNull();
    fireEvent.pointerUp(frameRoot(), at(95, 55));
    expect(edits.history.past).toHaveLength(0);
  });

  it('Ε11 — `]` on the frame turns the selected layer by +1° as ONE step (the physical key)', () => {
    render(<Harness />);
    act(() => edits.select(RECT_KEY));
    fireEvent.keyDown(frameRoot(), { key: ']', code: 'BracketRight' });
    expect(edits.history.past).toHaveLength(1);
    expect(edits.state.doc.edits[RECT_KEY]?.rotation).toBe(1);
    // The harness hands the overlay the SOURCE timeline (the workspace hands it the edited one), so each press turns
    // from the source's 0°: Shift+`[` ⇒ −15, a second ONE step.
    fireEvent.keyDown(frameRoot(), { key: '{', code: 'BracketLeft', shiftKey: true });
    expect(edits.history.past).toHaveLength(2);
    expect(edits.state.doc.edits[RECT_KEY]?.rotation).toBe(-15);
  });

  it('Ε12 — `[ ]` pressed elsewhere (e.g. the timeline lane, where they pick start/end) never turn the layer', () => {
    render(
      <>
        <Harness />
        <button type="button">lane</button>
      </>,
    );
    act(() => edits.select(RECT_KEY));
    fireEvent.keyDown(screen.getByRole('button', { name: 'lane' }), { key: ']', code: 'BracketRight' });
    fireEvent.keyDown(screen.getByText('media.frameEdit.instructions'), { key: '[', code: 'BracketLeft' });
    expect(edits.history.past).toHaveLength(0);
    expect(edits.state.doc.edits[RECT_KEY]).toBeUndefined();
  });

  describe('ADR-957 §3.30 — resize cursors turn with the layer; the angle is announced, once', () => {
    const PNG = 'data:image/png;base64,TURNED';
    const liveRegion = (container: HTMLElement) => container.querySelector('[aria-live="polite"]')?.textContent ?? '';
    const handleCursor = (container: HTMLElement, handle: string) =>
      container.querySelector<HTMLElement>(`[data-frame-handle="${handle}"]`)?.style.getPropertyValue('cursor');

    beforeEach(() => {
      const origCreate = document.createElement.bind(document);
      const ctx = new Proxy({}, { get: () => () => undefined, set: () => true });
      jest.spyOn(document, 'createElement').mockImplementation((tag: string) =>
        tag === 'canvas'
          ? ({ width: 0, height: 0, getContext: () => ctx, toDataURL: () => PNG } as unknown as HTMLCanvasElement)
          : origCreate(tag),
      );
    });
    afterEach(() => jest.mocked(document.createElement).mockRestore());

    it('Ε13 — a turned layer: the «top» handle gets the PNG at 30° with the nearest native fallback; the angle is announced', () => {
      const { container } = render(<Harness tl={TURNED_TL} />);
      act(() => edits.select(TURNED_KEY));
      expect(handleCursor(container, 'n')).toBe(`url("${PNG}") 12 12, nesw-resize`);
      expect(handleCursor(container, 'e')).toBe(`url("${PNG}") 12 12, nwse-resize`);
      expect(liveRegion(container)).toContain('media.frameEdit.turned {"deg":30}');
    });

    it('Ε13β — an unturned layer: the native keyword as before, and no angle in the announcement', () => {
      const { container } = render(<Harness />);
      act(() => edits.select(RECT_KEY));
      expect(handleCursor(container, 'n')).toBe('ns-resize');
      expect(handleCursor(container, 'nw')).toBe('nwse-resize');
      expect(liveRegion(container)).not.toContain('media.frameEdit.turned');
    });

    it('(θ) Ε14 — while a turn is dragged the live region does NOT change (announced at the end, never per frame)', () => {
      const { container } = render(<Harness tl={TURNED_TL} />);
      act(() => edits.select(TURNED_KEY));
      const before = liveRegion(container);
      const turnHandle = container.querySelector<HTMLElement>('[data-frame-turn-handle]');
      if (!turnHandle) throw new Error('no turn handle');
      fireEvent.pointerDown(turnHandle, at(50, 30));
      fireEvent.pointerMove(frameRoot(), at(80, 40));
      expect(edits.draft?.patch.rotation).not.toBe(30);
      expect(liveRegion(container)).toBe(before);
      fireEvent.pointerMove(frameRoot(), at(85, 60));
      expect(liveRegion(container)).toBe(before);
      fireEvent.pointerUp(frameRoot(), at(85, 60));
    });
  });

  it('Ε8 — no commit while an IME composition is open; unchanged text records nothing', () => {
    render(<Harness />);
    fireEvent.doubleClick(frameRoot(), at(20, 15));
    const field = screen.getByRole('textbox');
    fireEvent.keyDown(field, { key: 'Escape', isComposing: true });
    expect(screen.getByRole('textbox')).toBe(field);
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(edits.history.past).toHaveLength(0);
  });
});
