/**
 * ADR-957 §3.27 — the frame editor consumes ONLY its own keys; every other key stays the player's / the workspace's.
 */
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';

import { escapeClaimOf } from '@/lib/a11y/escape-layers';
import { __resetModalKeyboardScopeForTests, pushModalKeyboardScope } from '@/lib/a11y/keyboard-scope';

import {
  consumeFrameEditEscape,
  frameEditKeyAction,
  FRAME_EDIT_ESCAPE_OWNER_ID,
  type FrameEditKeyInput,
} from '../frame-edit-keys';

const key = (k: string, mods: Partial<FrameEditKeyInput> = {}): FrameEditKeyInput => ({
  key: k,
  shiftKey: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...mods,
});

const SELECTED_TEXT = { hasSelection: true, selectionIsText: true };
const SELECTED_SHAPE = { hasSelection: true, selectionIsText: false };
const NOTHING = { hasSelection: false, selectionIsText: false };

describe('frameEditKeyAction', () => {
  it('Tab / Shift+Tab cycle the layers, with or without a selection', () => {
    expect(frameEditKeyAction(key('Tab'), NOTHING)).toEqual({ kind: 'cycle', step: 1 });
    expect(frameEditKeyAction(key('Tab', { shiftKey: true }), SELECTED_SHAPE)).toEqual({ kind: 'cycle', step: -1 });
  });

  it('arrows nudge a selected layer (Shift ×10); without a selection they stay the player’s', () => {
    expect(frameEditKeyAction(key('ArrowLeft', { shiftKey: true }), SELECTED_SHAPE)).toEqual({
      kind: 'nudge',
      direction: { x: -1, y: 0 },
      shift: true,
    });
    expect(frameEditKeyAction(key('ArrowLeft'), NOTHING)).toBeNull();
  });

  it('Enter types only a selected TEXT layer', () => {
    expect(frameEditKeyAction(key('Enter'), SELECTED_TEXT)).toEqual({ kind: 'type' });
    expect(frameEditKeyAction(key('Enter'), SELECTED_SHAPE)).toBeNull();
    expect(frameEditKeyAction(key('Enter'), NOTHING)).toBeNull();
  });

  it('Escape is not a key action — it has its own owner (consumeFrameEditEscape)', () => {
    expect(frameEditKeyAction(key('Escape'), SELECTED_SHAPE)).toBeNull();
    expect(frameEditKeyAction(key('Escape'), NOTHING)).toBeNull();
  });

  it('a modifier (Ctrl · Cmd · Alt) is never ours: Ctrl+Z, Cmd+arrows belong to the workspace', () => {
    expect(frameEditKeyAction(key('ArrowLeft', { ctrlKey: true }), SELECTED_SHAPE)).toBeNull();
    expect(frameEditKeyAction(key('Tab', { metaKey: true }), SELECTED_SHAPE)).toBeNull();
    expect(frameEditKeyAction(key('Enter', { altKey: true }), SELECTED_TEXT)).toBeNull();
  });

  it('player keys are not ours (Space, J/K/L)', () => {
    for (const k of [' ', 'j', 'k', 'l']) expect(frameEditKeyAction(key(k), SELECTED_TEXT)).toBeNull();
  });

  it('§3.30 — `[` / `]` turn a selected layer by ∓1°, Shift ∓15° (Figma), by the PHYSICAL key', () => {
    expect(frameEditKeyAction(key(']', { code: 'BracketRight' }), SELECTED_SHAPE)).toEqual({ kind: 'rotate', stepDeg: 1 });
    expect(frameEditKeyAction(key('[', { code: 'BracketLeft' }), SELECTED_TEXT)).toEqual({ kind: 'rotate', stepDeg: -1 });
    // Shift on a US layout types `{` / `}` — the physical key still decides.
    expect(frameEditKeyAction(key('{', { code: 'BracketLeft', shiftKey: true }), SELECTED_SHAPE)).toEqual({ kind: 'rotate', stepDeg: -15 });
    expect(frameEditKeyAction(key('}', { code: 'BracketRight', shiftKey: true }), SELECTED_SHAPE)).toEqual({ kind: 'rotate', stepDeg: 15 });
  });

  it('§3.30 — another layout puts another character on the bracket keys: the code wins; no code ⇒ the key', () => {
    expect(frameEditKeyAction(key('+', { code: 'BracketRight' }), SELECTED_SHAPE)).toEqual({ kind: 'rotate', stepDeg: 1 });
    expect(frameEditKeyAction(key(']', { code: 'Digit9' }), SELECTED_SHAPE)).toBeNull();
    expect(frameEditKeyAction(key(']'), SELECTED_SHAPE)).toEqual({ kind: 'rotate', stepDeg: 1 });
    expect(frameEditKeyAction(key('['), SELECTED_SHAPE)).toEqual({ kind: 'rotate', stepDeg: -1 });
  });

  it('§3.30 — without a selection, or with Ctrl/Cmd/Alt, the brackets are not ours', () => {
    expect(frameEditKeyAction(key(']', { code: 'BracketRight' }), NOTHING)).toBeNull();
    expect(frameEditKeyAction(key(']', { code: 'BracketRight', ctrlKey: true }), SELECTED_SHAPE)).toBeNull();
    expect(frameEditKeyAction(key('[', { code: 'BracketLeft', altKey: true }), SELECTED_SHAPE)).toBeNull();
    expect(frameEditKeyAction(key('[', { code: 'BracketLeft', metaKey: true }), SELECTED_SHAPE)).toBeNull();
  });
});

describe('consumeFrameEditEscape — the escape-layers contract (rung 3, owner on the element)', () => {
  interface FakeEscape {
    readonly event: ReactKeyboardEvent<Element>;
    readonly prevented: () => boolean;
    readonly stopped: () => boolean;
    readonly native: KeyboardEvent;
  }

  function press(k: string, init: { defaultPrevented?: boolean; isComposing?: boolean } = {}): FakeEscape {
    let prevented = init.defaultPrevented ?? false;
    let stopped = false;
    const native = { isComposing: init.isComposing ?? false } as KeyboardEvent;
    const event = {
      key: k,
      get defaultPrevented() {
        return prevented;
      },
      nativeEvent: native,
      preventDefault: () => {
        prevented = true;
      },
      stopPropagation: () => {
        stopped = true;
      },
    } as unknown as ReactKeyboardEvent<Element>;
    return { event, prevented: () => prevented, stopped: () => stopped, native };
  }

  afterEach(() => __resetModalKeyboardScopeForTests());

  it('consumes ONLY when there was something to end: preventDefault + stopPropagation + claim', () => {
    const p = press('Escape');
    expect(consumeFrameEditEscape(p.event, () => true)).toBe(true);
    expect(p.prevented()).toBe(true);
    expect(p.stopped()).toBe(true);
    expect(escapeClaimOf(p.native)).toBe(FRAME_EDIT_ESCAPE_OWNER_ID);
  });

  it('nothing to end ⇒ the key goes on (two stages)', () => {
    const p = press('Escape');
    expect(consumeFrameEditEscape(p.event, () => false)).toBe(false);
    expect(p.prevented()).toBe(false);
    expect(p.stopped()).toBe(false);
    expect(escapeClaimOf(p.native)).toBeNull();
  });

  it('never asks `end` for another key, an owned press, an IME composition or behind a modal', () => {
    const end = jest.fn(() => true);
    expect(consumeFrameEditEscape(press('Enter').event, end)).toBe(false);
    expect(consumeFrameEditEscape(press('Escape', { defaultPrevented: true }).event, end)).toBe(false);
    expect(consumeFrameEditEscape(press('Escape', { isComposing: true }).event, end)).toBe(false);
    pushModalKeyboardScope();
    expect(consumeFrameEditEscape(press('Escape').event, end)).toBe(false);
    expect(end).not.toHaveBeenCalled();
  });
});
