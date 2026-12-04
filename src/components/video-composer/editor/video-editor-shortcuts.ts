/**
 * ADR-957 §3.20 — the keyboard map of the video editor WORKSPACE (the player's own keys stay in
 * `timeline-player-shortcuts`). Pure, so the map is tested without a DOM.
 *
 *   F      — stage focus: hide the top bar and the properties panel, the frame takes the window (DaVinci «Cinema»,
 *            Premiere «Maximize frame»). Esc leaves it (escape layer, see `useVideoEditorShortcuts`).
 *   \      — show / hide the properties panel (Premiere / Figma «toggle UI» habit).
 *   Alt+2  — move focus to the properties panel (F6-style region hop; Alt+1 = the player).
 *
 * 🔑 Single-character keys never fire from a text field, and never with Ctrl/Meta (WCAG 2.1.4 — they stay scoped to
 *   the workspace and cannot shadow browser shortcuts).
 *
 * @module components/video-composer/editor/video-editor-shortcuts
 */

export type VideoEditorCommand =
  | { readonly kind: 'toggle-stage-focus' }
  | { readonly kind: 'toggle-inspector' }
  | { readonly kind: 'focus-region'; readonly region: 'player' | 'inspector' };

export interface EditorShortcutKey {
  readonly key: string;
  readonly code: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  /** The event comes from a field that takes text (input · textarea · select · contenteditable). */
  readonly fromTextField: boolean;
}

export function videoEditorCommand(event: EditorShortcutKey): VideoEditorCommand | null {
  if (event.ctrlKey || event.metaKey) return null;
  if (event.altKey) {
    // `code`, not `key`: on macOS Alt+2 types «™» and on Greek layouts the key differs — the PHYSICAL key is stable.
    if (event.code === 'Digit1') return { kind: 'focus-region', region: 'player' };
    if (event.code === 'Digit2') return { kind: 'focus-region', region: 'inspector' };
    return null;
  }
  if (event.fromTextField) return null;
  if (event.code === 'KeyF') return { kind: 'toggle-stage-focus' };
  if (event.key === '\\' || event.code === 'Backslash') return { kind: 'toggle-inspector' };
  return null;
}

/** Whether a key event's target takes text — the single-character keys must leave it alone. */
export function isTextFieldTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
}
