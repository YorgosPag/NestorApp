/**
 * ADR-957 §3.27 — the ONE undo/redo history of the video editor: every kind of edit (layers today; audio and scene
 * transitions with Κ5/#6) is a step of the SAME stack (`@/lib/history/edit-history`), so Ctrl+Z undoes the last
 * thing the person did, whatever panel it came from (Premiere · CapCut · Figma). Never a second history per panel.
 *
 * 🔑 A step stores the WHOLE state of its kind before and after (each state is small plain JSON — the layer-edits
 *   document, later the audio recipe), tagged by `kind`: a discriminated union, so applying a step is type-checked
 *   per kind (`applyEditorStep` with one handler per kind — a new kind that forgets its handler does not compile).
 * 🔑 A step that changes nothing is not recorded (`editorStep` ⇒ `null`): a click that did not move a box is not
 *   an undo step.
 *
 * @module lib/media/video-composer/editor-history
 */

import type { HistoryEntry } from '@/lib/history/edit-history';
import type { LayerEditsDocument } from './layer-edits';

/** The state of one kind of edit, as the history stores it. Κ5/#6 adds `audio` and `transitions` here. */
export type VideoEditorHistoryState = { readonly kind: 'layer-edits'; readonly doc: LayerEditsDocument };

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

/** Applies a stored state through the handler of its kind. */
export function applyEditorStep(state: VideoEditorHistoryState, handlers: VideoEditorStepHandlers): void {
  switch (state.kind) {
    case 'layer-edits':
      handlers['layer-edits'](state);
      return;
  }
}
