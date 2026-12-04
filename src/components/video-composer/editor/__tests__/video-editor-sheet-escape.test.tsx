/**
 * @jest-environment jsdom
 *
 * ADR-957 §3.20 (δ) — the company Reel's editor over the contact page: a `FullscreenOverlay` surface, and on narrow
 * screens the properties panel is a bottom `Sheet` inside it.
 *
 *  Ε1 — Esc with the sheet open closes ONLY the sheet; the next Esc leaves the surface (one Esc = one frame outward,
 *       the rule of `use-fullscreen-surface`, A6 of `fullscreen-surface-behavior.test.tsx` — here for the Sheet).
 *  Ε2 — a workspace key pressed INSIDE the sheet (a portal) never reaches the workspace's handler, although React
 *       bubbles it there through the component tree.
 */

import React, { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { FullscreenOverlay } from '@/core/containers/FullscreenOverlay';
import { __resetEscapeLayersForTests } from '@/lib/a11y/escape-layers';

import { useVideoEditorShortcuts } from '../useVideoEditorShortcuts';

function Harness({ onToggleInspector }: { readonly onToggleInspector: () => void }): React.ReactElement {
  const [surfaceOpen, setSurfaceOpen] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(true);
  const playerRegion = React.useRef<HTMLElement>(null);
  const inspectorRegion = React.useRef<HTMLElement>(null);
  const shortcuts = useVideoEditorShortcuts({ playerRegion, inspectorRegion, toggleInspector: onToggleInspector });
  return (
    <>
      <FullscreenOverlay isFullscreen={surfaceOpen} onToggle={() => setSurfaceOpen(false)} ariaLabel="Reel">
        <section data-testid="workspace" onKeyDown={shortcuts.onKeyDown}>
          <button type="button">σκηνή</button>
          <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
            <SheetContent side="bottom" aria-describedby={undefined}>
              <SheetTitle>Ιδιότητες</SheetTitle>
              <button type="button">μέσα στο φύλλο</button>
            </SheetContent>
          </Sheet>
        </section>
      </FullscreenOverlay>
      <output data-testid="state">{`${surfaceOpen ? 'surface' : 'page'}|${sheetOpen ? 'sheet' : ''}`}</output>
    </>
  );
}

const stateOf = (): string => screen.getByTestId('state').textContent ?? '';

function press(target: Element, key: string, code: string): void {
  act(() => {
    fireEvent.keyDown(target, { key, code });
  });
}

afterEach(() => {
  __resetEscapeLayersForTests();
  document.body.classList.remove('overflow-hidden');
});

describe('Ε1 — Esc: the sheet first, then the surface', () => {
  test('Esc#1 closes only the sheet · Esc#2 closes the Reel surface', () => {
    render(<Harness onToggleInspector={jest.fn()} />);
    expect(stateOf()).toBe('surface|sheet');
    press(document.activeElement ?? document.body, 'Escape', 'Escape');
    expect(stateOf()).toBe('surface|');
    press(document.activeElement ?? document.body, 'Escape', 'Escape');
    expect(stateOf()).toBe('page|');
  });
});

describe('Ε2 — no workspace key from under / inside the sheet', () => {
  test('backslash inside the sheet does NOT toggle the inspector · on the stage it does', () => {
    const toggle = jest.fn();
    render(<Harness onToggleInspector={toggle} />);
    press(screen.getByRole('button', { name: 'μέσα στο φύλλο' }), '\\', 'Backslash');
    expect(toggle).not.toHaveBeenCalled();
    press(screen.getByRole('button', { name: 'σκηνή', hidden: true }), '\\', 'Backslash');
    expect(toggle).toHaveBeenCalledTimes(1);
  });
});
