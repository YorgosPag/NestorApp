/**
 * ADR-957 §3.20 — the video editor workspace keyboard map. Guards: single-character keys never fire from a text field
 * or with Ctrl/Meta (WCAG 2.1.4), and Alt+digit is read from the PHYSICAL key (`code`), whatever the layout types.
 */

import { isFromOtherSurface, videoEditorCommand, type EditorShortcutKey } from '../video-editor-shortcuts';

function key(k: string, code: string, mods: Partial<Omit<EditorShortcutKey, 'key' | 'code'>> = {}): EditorShortcutKey {
  return { key: k, code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, fromTextField: false, fromOtherSurface: false, ...mods };
}

describe('videoEditorCommand', () => {
  it('F toggles stage focus — on Latin and on Greek layouts alike (physical key)', () => {
    expect(videoEditorCommand(key('f', 'KeyF'))).toEqual({ kind: 'toggle-stage-focus' });
    expect(videoEditorCommand(key('φ', 'KeyF'))).toEqual({ kind: 'toggle-stage-focus' });
  });

  it('backslash toggles the properties panel', () => {
    expect(videoEditorCommand(key('\\', 'Backslash'))).toEqual({ kind: 'toggle-inspector' });
  });

  it('Alt+1 / Alt+2 move focus between player and panel, even when Alt types another character', () => {
    expect(videoEditorCommand(key('¡', 'Digit1', { altKey: true }))).toEqual({ kind: 'focus-region', region: 'player' });
    expect(videoEditorCommand(key('™', 'Digit2', { altKey: true }))).toEqual({ kind: 'focus-region', region: 'inspector' });
  });

  it('Alt+2 works from a text field; F and backslash do not', () => {
    expect(videoEditorCommand(key('2', 'Digit2', { altKey: true, fromTextField: true }))).toEqual({
      kind: 'focus-region',
      region: 'inspector',
    });
    expect(videoEditorCommand(key('f', 'KeyF', { fromTextField: true }))).toBeNull();
    expect(videoEditorCommand(key('\\', 'Backslash', { fromTextField: true }))).toBeNull();
  });

  it('Ctrl/Cmd+Z undo · Ctrl/Cmd+Shift+Z and Ctrl+Y redo (§3.27) — by the PHYSICAL key, Greek layout included', () => {
    expect(videoEditorCommand(key('z', 'KeyZ', { ctrlKey: true }))).toEqual({ kind: 'undo' });
    expect(videoEditorCommand(key('ζ', 'KeyZ', { metaKey: true }))).toEqual({ kind: 'undo' });
    expect(videoEditorCommand(key('Z', 'KeyZ', { ctrlKey: true, shiftKey: true }))).toEqual({ kind: 'redo' });
    expect(videoEditorCommand(key('y', 'KeyY', { ctrlKey: true }))).toEqual({ kind: 'redo' });
  });

  it('undo/redo never from a text field (it keeps its own undo), another surface, or with Alt', () => {
    expect(videoEditorCommand(key('z', 'KeyZ', { ctrlKey: true, fromTextField: true }))).toBeNull();
    expect(videoEditorCommand(key('z', 'KeyZ', { ctrlKey: true, fromOtherSurface: true }))).toBeNull();
    expect(videoEditorCommand(key('z', 'KeyZ', { ctrlKey: true, altKey: true }))).toBeNull();
    expect(videoEditorCommand(key('z', 'KeyZ'))).toBeNull();
  });

  it('never takes another key with Ctrl or Meta (browser shortcuts stay the browser’s)', () => {
    expect(videoEditorCommand(key('f', 'KeyF', { ctrlKey: true }))).toBeNull();
    expect(videoEditorCommand(key('f', 'KeyF', { metaKey: true }))).toBeNull();
    expect(videoEditorCommand(key('2', 'Digit2', { altKey: true, ctrlKey: true }))).toBeNull();
  });

  it('ignores keys it does not map, and Alt with other keys', () => {
    expect(videoEditorCommand(key('g', 'KeyG'))).toBeNull();
    expect(videoEditorCommand(key('f', 'KeyF', { altKey: true }))).toBeNull();
  });
});

describe('keys from another surface (§3.20 (δ) — the properties Sheet, a Select list, a dialog)', () => {
  it('takes NO key whose target lives outside the workspace — not F, not backslash, not Alt+1/2', () => {
    for (const k of [key('f', 'KeyF'), key('\\', 'Backslash'), key('1', 'Digit1', { altKey: true })]) {
      expect(videoEditorCommand({ ...k, fromOtherSurface: true })).toBeNull();
    }
  });

  it('isFromOtherSurface: inside the root = own key · a portal node in <body> = other surface', () => {
    const root = document.createElement('div');
    const inside = document.createElement('button');
    root.append(inside);
    const portal = document.createElement('div');
    document.body.append(root, portal);
    expect(isFromOtherSurface(root, inside)).toBe(false);
    expect(isFromOtherSurface(root, root)).toBe(false);
    expect(isFromOtherSurface(root, portal)).toBe(true);
    expect(isFromOtherSurface(root, null)).toBe(true);
  });
});
