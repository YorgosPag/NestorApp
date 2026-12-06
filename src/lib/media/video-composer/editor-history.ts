/**
 * ADR-957 §3.27 · §3.19 · §3.31 — the ONE undo/redo history of the video editor: every kind of edit (layers · audio ·
 * scene transitions · discarding a stale recipe edit) is a step of the SAME stack (`@/lib/history/edit-history`), so Ctrl+Z undoes the last
 * thing the person did, whatever panel it came from (Premiere · CapCut · Figma). Never a second history per panel.
 *
 * 🔑 A step stores the WHOLE state of its kind before and after (each state is small plain JSON — the layer-edits
 *   document, the audio recipe `TimelineAudio`), tagged by `kind`: a discriminated union, so applying a step is type-checked
 *   per kind (`applyEditorStep` with one handler per kind — a new kind that forgets its handler does not compile).
 * 🔑 A step that changes nothing is not recorded (`editorStep` ⇒ `null`): a click that did not move a box is not
 *   an undo step.
 *
 * @module lib/media/video-composer/editor-history
 */

import type { HistoryEntry } from '@/lib/history/edit-history';
import type { LayerEditsDocument } from './layer-edits';
import type { StaleRecipeEdit } from './recipe/bind-recipe';
import type { SceneTransitionOverrides } from './scene-transition-settings';
import type { TimelineAudio } from './timeline-types';

/**
 * The state of one kind of edit, as the history stores it. §3.31 (Κ5 Φ2): `transitions` (the editor's overrides —
 * Δ1, every edit in the ONE history) and `recipe-stale` (the stale recipe edits — Δ2, discarding one is undoable,
 * like Gmail / Figma, instead of a confirmation dialog).
 */
export type VideoEditorHistoryState =
  | { readonly kind: 'layer-edits'; readonly doc: LayerEditsDocument }
  | { readonly kind: 'audio'; readonly audio: TimelineAudio }
  | { readonly kind: 'transitions'; readonly overrides: SceneTransitionOverrides }
  | { readonly kind: 'recipe-stale'; readonly stale: readonly StaleRecipeEdit[] };

export type VideoEditorHistoryKind = VideoEditorHistoryState['kind'];

export type VideoEditorHistoryEntry = HistoryEntry<VideoEditorHistoryState>;

/** One handler per kind: what applying a stored state of that kind means for the editor. */
export type VideoEditorStepHandlers = {
  readonly [K in VideoEditorHistoryKind]: (state: Extract<VideoEditorHistoryState, { kind: K }>) => void;
};

/** A step from `before` to `after` of the layer edits; the same document (nothing changed) ⇒ `null`. */
export function layerEditsStep(before: LayerEditsDocument, after: LayerEditsDocument): VideoEditorHistoryEntry | null {
  if (before === after) return null;
  return { before: { kind: 'layer-edits', doc: before }, after: { kind: 'layer-edits', doc: after } };
}

/**
 * §3.19 — a step from `before` to `after` of the audio recipe. `applyAudioEdit` returns the SAME object for a no-op
 * (unknown clip, full lane, same value) ⇒ `null`: nothing to undo. One gesture = one step (the lane commits on pointerup).
 */
export function audioStep(before: TimelineAudio, after: TimelineAudio): VideoEditorHistoryEntry | null {
  if (before === after) return null;
  return { before: { kind: 'audio', audio: before }, after: { kind: 'audio', audio: after } };
}

/** §3.31 Δ1 — a step of the scene transitions; the same overrides object (nothing changed) ⇒ `null`. */
export function transitionsStep(before: SceneTransitionOverrides, after: SceneTransitionOverrides): VideoEditorHistoryEntry | null {
  if (before === after) return null;
  return { before: { kind: 'transitions', overrides: before }, after: { kind: 'transitions', overrides: after } };
}

/** §3.31 Δ2 — a step of the stale recipe edits (discarding one); the same list ⇒ `null`. */
export function recipeStaleStep(before: readonly StaleRecipeEdit[], after: readonly StaleRecipeEdit[]): VideoEditorHistoryEntry | null {
  if (before === after) return null;
  return { before: { kind: 'recipe-stale', stale: before }, after: { kind: 'recipe-stale', stale: after } };
}

/** Applies a stored state through the handler of its kind. */
export function applyEditorStep(state: VideoEditorHistoryState, handlers: VideoEditorStepHandlers): void {
  switch (state.kind) {
    case 'layer-edits':
      handlers['layer-edits'](state);
      return;
    case 'audio':
      handlers.audio(state);
      return;
    case 'transitions':
      handlers.transitions(state);
      return;
    case 'recipe-stale':
      handlers['recipe-stale'](state);
      return;
  }
}
