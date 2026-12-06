/**
 * ADR-957 §3.27 — what a key does on the frame editor. The overlay asks it and calls `preventDefault` ONLY for what it
 * consumes, so every other key reaches the player (J/K/L, Space) and the workspace shortcuts — the player skips
 * `defaultPrevented` keys.
 *
 * - Tab / Shift+Tab: the next layer on screen, down / up the stack (Figma); past the end, Tab leaves the frame.
 * - Arrows (a layer selected): nudge 1 output pixel, Shift ×10. Without a selection they stay the player's.
 * - Enter (a text layer selected): type its text in place.
 * - `[` / `]` (a layer selected): turn −1° / +1°, Shift ±15° (ADR-957 §3.30 Π7, Figma). Asked by the PHYSICAL key
 *   (`code`): Shift turns `[` into `{`, and a Greek layout types other characters on the same key.
 * - Escape: {@link consumeFrameEditEscape} — the ONE place the frame editor (overlay AND in-place text field) asks
 *   «is it Escape?» (allowlist `escape-command-bus`, with reason). Two stages (Figma · VS Code · Revit): it consumes
 *   the key ONLY while there is something to end (a drag, a selection, typing); with nothing left the key bubbles on
 *   — to the workspace's stage-focus layer (`useVideoEditorShortcuts`, `escape-layers`) or a dialog around it.
 *
 * @module components/video-composer/frame-edit/frame-edit-keys
 */

import type { KeyboardEvent } from 'react';

import { claimEscape } from '@/lib/a11y/escape-layers';
import { isModalKeyboardScopeActive } from '@/lib/a11y/keyboard-scope';
import { ROTATION_SNAP, type FramePoint } from '@/lib/media/video-composer';

/** The owner of the press in the `escape-layers` contract (ADR-364 §10.15.γ — rung 3, «owner on the element»). */
export const FRAME_EDIT_ESCAPE_OWNER_ID = 'video-composer/frame-edit';

/**
 * Escape on the frame editor, following the `escape-layers` ownership contract: never if someone already owns the press
 * (`defaultPrevented`), never inside an IME composition, never behind a modal. `end` ends whatever is open and says
 * whether there was something; only then is the key consumed (`preventDefault` + `stopPropagation` + `claimEscape`).
 *
 * @returns `true` ⇒ consumed · `false` ⇒ not Escape, not ours, or nothing to end (the key goes on).
 */
export function consumeFrameEditEscape(event: KeyboardEvent<Element>, end: () => boolean): boolean {
  if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing) return false;
  if (isModalKeyboardScopeActive() || !end()) return false;
  event.preventDefault();
  event.stopPropagation();
  claimEscape(event.nativeEvent, FRAME_EDIT_ESCAPE_OWNER_ID);
  return true;
}

export type FrameEditKeyAction =
  | { readonly kind: 'cycle'; readonly step: 1 | -1 }
  | { readonly kind: 'nudge'; readonly direction: FramePoint; readonly shift: boolean }
  | { readonly kind: 'type' }
  | { readonly kind: 'rotate'; readonly stepDeg: number };

export interface FrameEditKeyInput {
  readonly key: string;
  /** The physical key (`KeyboardEvent.code`); absent ⇒ judged by `key` alone. */
  readonly code?: string;
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
}

export interface FrameEditKeyContext {
  readonly hasSelection: boolean;
  readonly selectionIsText: boolean;
}

/** Physical key → turn direction: `]` clockwise (+), `[` counter-clockwise (−). */
const TURN_KEYS: Readonly<Record<string, 1 | -1>> = { BracketLeft: -1, BracketRight: 1 };

function turnDirection(event: FrameEditKeyInput): 1 | -1 | undefined {
  if (event.code !== undefined && event.code !== '') return TURN_KEYS[event.code];
  return event.key === '[' ? -1 : event.key === ']' ? 1 : undefined;
}

const ARROWS: Readonly<Record<string, FramePoint>> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

/**
 * The action of a key, or `null` ⇒ not ours (the key goes on to the player and the workspace). Pure (tested without a
 * DOM). Escape is NOT here — it has its own owner, {@link consumeFrameEditEscape}.
 */
export function frameEditKeyAction(event: FrameEditKeyInput, ctx: FrameEditKeyContext): FrameEditKeyAction | null {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  if (event.key === 'Tab') return { kind: 'cycle', step: event.shiftKey ? -1 : 1 };
  const direction = ARROWS[event.key];
  if (direction) return ctx.hasSelection ? { kind: 'nudge', direction, shift: event.shiftKey } : null;
  if (event.key === 'Enter' && !event.shiftKey) return ctx.selectionIsText ? { kind: 'type' } : null;
  const turn = turnDirection(event);
  if (turn === undefined || !ctx.hasSelection) return null;
  const { keyStepDeg, shiftStepDeg } = ROTATION_SNAP;
  return { kind: 'rotate', stepDeg: turn * (event.shiftKey ? shiftStepDeg : keyStepDeg) };
}
