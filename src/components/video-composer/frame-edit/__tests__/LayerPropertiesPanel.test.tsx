/**
 * @jest-environment jsdom
 *
 * ADR-957 §3.28 (Φ2β) — the «Layer» tab: one line instead of empty fields when nothing is selected, ONE undo step
 * per commit (a number on Enter, the colour on the picker's `change` — never on each `input`), only the weights the
 * typeface really has, and «Reset layer» as ONE step that undo brings back.
 *
 * The Radix Select is replaced by a native `<select>` (its menu needs a portal and pointer events jsdom lacks): the
 * test checks WHICH options the panel offers and WHAT it commits, not Radix.
 */

import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';

import type { TimelineLayer } from '@/lib/media/video-composer';
import { chapter, scene, timeline } from '@/lib/media/video-composer/__tests__/timeline-fixtures';

import { useLayerEdits, type LayerEditsController } from '../../editor/use-layer-edits';
import { LayerPropertiesPanel } from '../LayerPropertiesPanel';

jest.mock('@/i18n/hooks/useTranslation', () => ({
  useTranslation: () =>
    jest.requireActual<typeof import('@/test-utils/i18n-mock')>('@/test-utils/i18n-mock').keyEchoTranslation(),
}));

type Kids = { readonly children?: React.ReactNode };

jest.mock('@/components/ui/select', () => ({
  Select: ({ value, onValueChange, children }: Kids & { value?: string; onValueChange: (value: string) => void }) => (
    <select value={value ?? ''} onChange={(event) => onValueChange(event.target.value)}>{children}</select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: Kids) => <>{children}</>,
  SelectItem: ({ value, children }: Kids & { value: string }) => <option value={value}>{children}</option>,
}));

const TEXT: TimelineLayer = {
  id: 't', kind: 'text', text: 'Γεια', fontSize: 0.05, fontWeight: 400, color: '#ffffff', fontId: 'liberation-sans',
  align: 'start', verticalAlign: 'top', box: { x: 0.1, y: 0.1, w: 0.4, h: 0.2 },
};
const RECT: TimelineLayer = { id: 'r', kind: 'rect', fill: '#000', box: { x: 0.6, y: 0.6, w: 0.3, h: 0.3 } };
const TL = timeline([chapter('c', [scene('s', 2, [TEXT, RECT])])]);
const TEXT_KEY = 's/t';
const RECT_KEY = 's/r';

let edits: LayerEditsController;

function Harness() {
  edits = useLayerEdits();
  return <LayerPropertiesPanel timeline={TL} edits={edits} />;
}

const steps = () => edits.history.past.length;
const colourField = () => screen.getByLabelText('media.frameEdit.panel.text.colour');
const resetButton = () => screen.getByRole('button', { name: 'media.frameEdit.panel.reset' });

describe('LayerPropertiesPanel', () => {
  it('Π1 — nothing selected (or a stale key) ⇒ one line, no fields', () => {
    render(<Harness />);
    expect(screen.getByText('media.frameEdit.panel.empty')).toBeInTheDocument();
    act(() => edits.select('s/gone'));
    expect(screen.getByText('media.frameEdit.panel.empty')).toBeInTheDocument();
    expect(screen.queryByRole('spinbutton')).toBeNull();
  });

  it('Π2 — X in output pixels commits on Enter as ONE step, into the layer’s own box', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    act(() => edits.select(TEXT_KEY));
    const x = screen.getByRole('spinbutton', { name: 'media.frameEdit.panel.box.x' });
    expect(x).toHaveAttribute('aria-valuenow', '108');
    await user.click(x);
    await user.clear(x);
    await user.type(x, '216{Enter}');
    expect(steps()).toBe(1);
    expect(edits.state.doc.edits[TEXT_KEY]?.box?.x).toBeCloseTo(0.2);
  });

  it('Π3 — a text box has auto height (H shown, not typed); a shape has no typography', () => {
    render(<Harness />);
    act(() => edits.select(TEXT_KEY));
    expect(screen.getByRole('spinbutton', { name: 'media.frameEdit.panel.box.h' })).toBeDisabled();
    act(() => edits.select(RECT_KEY));
    expect(screen.getByRole('spinbutton', { name: 'media.frameEdit.panel.box.h' })).toBeEnabled();
    expect(screen.queryByLabelText('media.frameEdit.panel.text.colour')).toBeNull();
  });

  it('Π4 — colour: moving inside the picker (`input`) records NOTHING; closing it (`change`) records ONE step', () => {
    render(<Harness />);
    act(() => edits.select(TEXT_KEY));
    fireEvent.input(colourField(), { target: { value: '#00ff00' } });
    fireEvent.input(colourField(), { target: { value: '#00ee00' } });
    expect(steps()).toBe(0);
    fireEvent.change(colourField(), { target: { value: '#ff0000' } });
    expect(steps()).toBe(1);
    expect(edits.state.doc.edits[TEXT_KEY]?.color).toBe('#ff0000');
  });

  it('Π5 — Liberation Sans offers only its two real weights', () => {
    render(<Harness />);
    act(() => edits.select(TEXT_KEY));
    const [, weight] = screen.getAllByRole('combobox');
    const offered = Array.from(weight.querySelectorAll('option'), (option) => option.value);
    expect(offered).toEqual(['400', '700']);
    fireEvent.change(weight, { target: { value: '700' } });
    expect(steps()).toBe(1);
    expect(edits.state.doc.edits[TEXT_KEY]?.fontWeight).toBe(700);
  });

  it('Π7 — rotation (°): 270 on Enter commits −90 (wrapped to (−180, 180]) as ONE step', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    act(() => edits.select(RECT_KEY));
    const angle = screen.getByRole('spinbutton', { name: 'media.frameEdit.panel.box.rotation' });
    expect(angle).toHaveAttribute('aria-valuenow', '0');
    await user.click(angle);
    await user.clear(angle);
    await user.type(angle, '270{Enter}');
    expect(steps()).toBe(1);
    expect(edits.state.doc.edits[RECT_KEY]?.rotation).toBe(-90);
  });

  it('Π6 — Reset: disabled without an edit; ONE step; undo brings the edit back', () => {
    render(<Harness />);
    act(() => edits.select(TEXT_KEY));
    expect(resetButton()).toBeDisabled();
    act(() => edits.edit(TEXT_KEY, { color: '#ff0000' }));
    const edited = edits.state.doc;
    fireEvent.click(resetButton());
    expect(steps()).toBe(2);
    expect(TEXT_KEY in edits.state.doc.edits).toBe(false);
    expect(resetButton()).toBeDisabled();
    act(() => edits.undo());
    expect(edits.state.doc).toBe(edited);
  });
});
