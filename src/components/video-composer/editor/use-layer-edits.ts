'use client';

/**
 * ADR-957 §3.27 — the frame-edit state of the video editor: the person's layer-edits document, the selected layer and
 * the layer whose text is being typed. Its undo steps go to the ONE editor history (`use-editor-history`), which it
 * does not own: the same stack holds the audio (§3.19) and, with #6, the scene transitions.
 *
 * 🔑 One reducer, pure (`layerEditsReducer`), so every transition is tested without React: a gesture commits ONE
 *   change (pointerup · the end of typing · one arrow press) ⇒ ONE step (`layerEditsStep`).
 * 🔑 A change that changes nothing records nothing (`layerEditsStep` ⇒ `null`).
 * 🔑 Undo/redo come back as `restore`: the document is set, nothing is recorded (restoring is not a new edit).
 * 🔑 Selection and the text being typed are UI state: never in the history, never stored.
 *
 * @module components/video-composer/editor/use-layer-edits
 */

import { useCallback, useMemo, useRef, useState } from 'react';

import type { History } from '@/lib/history/edit-history';
import {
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

import { useEditorHistory, useEditorStepHandler, type EditorHistoryController } from './use-editor-history';

export interface LayerEditsState {
  readonly doc: LayerEditsDocument;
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
  /** A stored document of the history (undo/redo) — set as is, never recorded. */
  | { readonly type: 'restore'; readonly doc: LayerEditsDocument };

export function initialLayerEditsState(doc: LayerEditsDocument = EMPTY_LAYER_EDITS): LayerEditsState {
  return { doc, selectedKey: null, typingKey: null };
}

/** The current document replaced by `doc` — the same state when nothing changed (same document). */
function withDoc(state: LayerEditsState, doc: LayerEditsDocument): LayerEditsState {
  return doc === state.doc ? state : { ...state, doc };
}

export function layerEditsReducer(state: LayerEditsState, action: LayerEditsAction): LayerEditsState {
  switch (action.type) {
    case 'edit':
      return withDoc(state, applyLayerEdit(state.doc, action.key, action.patch));
    case 'reset':
      return withDoc(state, removeLayerEdit(state.doc, action.key));
    case 'select':
      return state.selectedKey === action.key ? state : { ...state, selectedKey: action.key, typingKey: null };
    case 'type-start':
      return { ...state, selectedKey: action.key, typingKey: action.key };
    case 'type-end':
      return state.typingKey === null ? state : { ...state, typingKey: null };
    case 'restore':
      // Undo while typing would pull the document out from under the textarea ⇒ typing ends with it.
      return state.doc === action.doc && state.typingKey === null ? state : { ...state, doc: action.doc, typingKey: null };
  }
}

export interface LayerEditsController {
  readonly state: LayerEditsState;
  /** The ONE editor history this controller records into (read-only here). */
  readonly history: History<VideoEditorHistoryState>;
  readonly edit: (key: string, patch: LayerEdit) => void;
  /** «Reset this layer»: back to the source, as ONE step. */
  readonly reset: (key: string) => void;
  readonly select: (key: string | null) => void;
  readonly startTyping: (key: string) => void;
  readonly endTyping: () => void;
  /** Undo/redo of the ONE editor history — whatever kind its last step is. */
  readonly undo: () => void;
  readonly redo: () => void;
  /** ADR-957 §3.31 Δ3 — replaces the document WITHOUT a step (a rebuilt source re-binds it; not an edit of the person). */
  readonly restore: (doc: LayerEditsDocument) => void;
}

/**
 * The frame-edit state, recording into `history` — the editor's ONE history. Without one (a surface that edits layers
 * alone, a test) it records into a history of its own.
 */
export function useLayerEdits(history?: EditorHistoryController, initialDoc?: LayerEditsDocument): LayerEditsController {
  const own = useEditorHistory();
  const owner = history ?? own;
  const { record, undo, redo } = owner;
  const [state, setState] = useState(() => initialLayerEditsState(initialDoc));
  const latest = useRef(state);
  const dispatch = useCallback((action: LayerEditsAction) => {
    const before = latest.current;
    const after = layerEditsReducer(before, action);
    if (after === before) return;
    latest.current = after;
    setState(after);
    if (action.type !== 'restore') record(layerEditsStep(before.doc, after.doc));
  }, [record]);
  useEditorStepHandler(owner, 'layer-edits', (stored) => dispatch({ type: 'restore', doc: stored.doc }));
  const edit = useCallback((key: string, patch: LayerEdit) => dispatch({ type: 'edit', key, patch }), [dispatch]);
  const reset = useCallback((key: string) => dispatch({ type: 'reset', key }), [dispatch]);
  const select = useCallback((key: string | null) => dispatch({ type: 'select', key }), [dispatch]);
  const startTyping = useCallback((key: string) => dispatch({ type: 'type-start', key }), [dispatch]);
  const endTyping = useCallback(() => dispatch({ type: 'type-end' }), [dispatch]);
  const restore = useCallback((doc: LayerEditsDocument) => dispatch({ type: 'restore', doc }), [dispatch]);
  return useMemo(
    () => ({ state, history: owner.history, edit, reset, select, startTyping, endTyping, undo, redo, restore }),
    [state, owner.history, edit, reset, select, startTyping, endTyping, undo, redo, restore],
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
