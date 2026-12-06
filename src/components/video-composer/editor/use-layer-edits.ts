'use client';

/**
 * ADR-957 §3.27 — the frame-edit state of the video editor: the person's layer-edits document, the selected layer,
 * the layer whose text is being typed, and the ONE undo/redo history of the editor (`editor-history`).
 *
 * 🔑 One reducer, pure (`layerEditsReducer`), so every transition is tested without React: a gesture commits ONE
 *   step (pointerup · the end of typing · one arrow press), undo/redo apply a stored state through the handler of its
 *   kind (`applyEditorStep`) — the same stack Κ5/#6 extends with audio and scene transitions.
 * 🔑 A change that changes nothing records nothing (`layerEditsStep` ⇒ `null`).
 * 🔑 Selection and the text being typed are UI state: never in the history, never stored.
 *
 * @module components/video-composer/editor/use-layer-edits
 */

import { useCallback, useMemo, useReducer, useRef } from 'react';

import { emptyHistory, recordHistory, redoHistory, undoHistory, type History } from '@/lib/history/edit-history';
import {
  applyEditorStep,
  applyLayerEdit,
  createCanvasTextMeasure,
  EMPTY_LAYER_EDITS,
  layerEditsStep,
  removeLayerEdit,
  withLayerEdits,
  type LayerEdit,
  type LayerEditsDocument,
  type TimelineTextMeasure,
  type VideoEditorHistoryState,
  type VideoTimeline,
} from '@/lib/media/video-composer';

export interface LayerEditsState {
  readonly doc: LayerEditsDocument;
  readonly history: History<VideoEditorHistoryState>;
  /** `layerEditKey(sceneId, layerId)` of the selected layer. */
  readonly selectedKey: string | null;
  /** The layer whose text is being typed on the frame. */
  readonly typingKey: string | null;
}

export type LayerEditsAction =
  | { readonly type: 'edit'; readonly key: string; readonly patch: LayerEdit }
  | { readonly type: 'reset'; readonly key: string }
  | { readonly type: 'select'; readonly key: string | null }
  | { readonly type: 'type-start'; readonly key: string }
  | { readonly type: 'type-end' }
  | { readonly type: 'undo' }
  | { readonly type: 'redo' };

export function initialLayerEditsState(doc: LayerEditsDocument = EMPTY_LAYER_EDITS): LayerEditsState {
  return { doc, history: emptyHistory(), selectedKey: null, typingKey: null };
}

function withEdit(state: LayerEditsState, key: string, patch: LayerEdit): LayerEditsState {
  return withDoc(state, applyLayerEdit(state.doc, key, patch));
}

/** One history step from the current document to `doc` — none when nothing changed (same document). */
function withDoc(state: LayerEditsState, doc: LayerEditsDocument): LayerEditsState {
  const step = layerEditsStep(state.doc, doc);
  return step ? { ...state, doc, history: recordHistory(state.history, step) } : state;
}

/** A stored state of the history, applied to the frame-edit state (one handler per kind). */
function restored(state: LayerEditsState, history: History<VideoEditorHistoryState>, apply: VideoEditorHistoryState): LayerEditsState {
  let doc = state.doc;
  applyEditorStep(apply, { 'layer-edits': (stored) => { doc = stored.doc; } });
  // Undo while typing would pull the document out from under the textarea ⇒ typing ends with it.
  return { ...state, doc, history, typingKey: null };
}

export function layerEditsReducer(state: LayerEditsState, action: LayerEditsAction): LayerEditsState {
  switch (action.type) {
    case 'edit':
      return withEdit(state, action.key, action.patch);
    case 'reset':
      return withDoc(state, removeLayerEdit(state.doc, action.key));
    case 'select':
      return state.selectedKey === action.key ? state : { ...state, selectedKey: action.key, typingKey: null };
    case 'type-start':
      return { ...state, selectedKey: action.key, typingKey: action.key };
    case 'type-end':
      return state.typingKey === null ? state : { ...state, typingKey: null };
    case 'undo':
    case 'redo': {
      const step = action.type === 'undo' ? undoHistory(state.history) : redoHistory(state.history);
      return step.apply ? restored(state, step.history, step.apply) : state;
    }
  }
}

export interface LayerEditsController {
  readonly state: LayerEditsState;
  readonly edit: (key: string, patch: LayerEdit) => void;
  /** «Reset this layer»: back to the source, as ONE step. */
  readonly reset: (key: string) => void;
  readonly select: (key: string | null) => void;
  readonly startTyping: (key: string) => void;
  readonly endTyping: () => void;
  readonly undo: () => void;
  readonly redo: () => void;
}

export function useLayerEdits(initialDoc?: LayerEditsDocument): LayerEditsController {
  const [state, dispatch] = useReducer(layerEditsReducer, initialDoc, initialLayerEditsState);
  const edit = useCallback((key: string, patch: LayerEdit) => dispatch({ type: 'edit', key, patch }), []);
  const reset = useCallback((key: string) => dispatch({ type: 'reset', key }), []);
  const select = useCallback((key: string | null) => dispatch({ type: 'select', key }), []);
  const startTyping = useCallback((key: string) => dispatch({ type: 'type-start', key }), []);
  const endTyping = useCallback(() => dispatch({ type: 'type-end' }), []);
  const undo = useCallback(() => dispatch({ type: 'undo' }), []);
  const redo = useCallback(() => dispatch({ type: 'redo' }), []);
  return useMemo(
    () => ({ state, edit, reset, select, startTyping, endTyping, undo, redo }),
    [state, edit, reset, select, startTyping, endTyping, undo, redo],
  );
}

/**
 * The source with the person's layer edits — the FIRST step of the editor's one timeline (before transitions and
 * audio). The canvas measurer is created on the first measurement only: with no edits nothing is measured, so the
 * server render never asks for a canvas.
 */
export function useEditedTimeline(source: VideoTimeline, doc: LayerEditsDocument): VideoTimeline {
  const measurer = useRef<TimelineTextMeasure | null>(null);
  return useMemo(() => {
    const measure: TimelineTextMeasure = (text, fontPx, fontWeight, fontFamily) => {
      measurer.current ??= createCanvasTextMeasure(source.fontFamily);
      return measurer.current(text, fontPx, fontWeight, fontFamily);
    };
    return withLayerEdits(source, doc, measure);
  }, [source, doc]);
}
