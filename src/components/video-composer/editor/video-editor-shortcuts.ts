/**
 * ADR-957 §3.20 — the keyboard map of the video editor WORKSPACE (the player's own keys stay in
 * `timeline-player-shortcuts`). Pure, so the map is tested without a DOM.
 *
 *   F      — stage focus: hide the top bar and the properties panel, the frame takes the window (DaVinci «Cinema»,
 *            Premiere «Maximize frame»). Esc leaves it (escape layer, see `useVideoEditorShortcuts`).
 *   \      — show / hide the properties panel (Premiere / Figma «toggle UI» habit).
 *   Alt+2  — move focus to the properties panel (F6-style region hop; Alt+1 = the player).
 *   Ctrl/Cmd+Z · Ctrl/Cmd+Shift+Z · Ctrl+Y — undo / redo of the ONE editor history (§3.27, `editor-history`). Never
 *            from a text field: a field keeps its own undo (the frame's inline textarea included).
 *
 * 🔑 Single-character keys never fire from a text field, and never with Ctrl/Meta (WCAG 2.1.4 — they stay scoped to
 *   the workspace and cannot shadow browser shortcuts).
 * 🔑 **No key from another surface** (§3.20 (δ)): React bubbles a key through a PORTAL to its React parent, so a key
 *   pressed in the properties Sheet, a Select list or a dialog would reach the workspace root. A key whose target is
 *   not inside the workspace's own DOM is never the workspace's — not even Alt+1/2.
 *
 * @module components/video-composer/editor/video-editor-shortcuts
 */

export type VideoEditorCommand =
  | { readonly kind: 'toggle-stage-focus' }
  | { readonly kind: 'toggle-inspector' }
  | { readonly kind: 'focus-region'; readonly region: 'player' | 'inspector' }
  | { readonly kind: 'undo' }
  | { readonly kind: 'redo' };

export interface EditorShortcutKey {
  readonly key: string;
  readonly code: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
  /** The event comes from a field that takes text (input · textarea · select · contenteditable). */
  readonly fromTextField: boolean;
  /** The target is NOT inside the workspace's own DOM (a portal: Sheet · Select list · dialog). */
  readonly fromOtherSurface: boolean;
}

/**
 * Undo / redo by the PHYSICAL key (`code`): on a Greek layout Ctrl+Z types «ζ» — the key is still KeyZ.
 * Alt held ⇒ not ours.
 */
function historyCommand(event: EditorShortcutKey): VideoEditorCommand | null {
  if (event.altKey || event.fromTextField) return null;
  if (event.code === 'KeyZ') return { kind: event.shiftKey ? 'redo' : 'undo' };
  if (event.code === 'KeyY' && event.ctrlKey && !event.shiftKey) return { kind: 'redo' };
  return null;
}

export function videoEditorCommand(event: EditorShortcutKey): VideoEditorCommand | null {
  if (event.fromOtherSurface) return null;
  if (event.ctrlKey || event.metaKey) return historyCommand(event);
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

/** Whether a key event comes from outside the workspace's own DOM (a portal bubbling through the React tree). */
export function isFromOtherSurface(root: Element, target: EventTarget | null): boolean {
  return !(target instanceof Node) || !root.contains(target);
}
