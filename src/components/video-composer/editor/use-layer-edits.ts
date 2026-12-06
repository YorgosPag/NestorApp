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
 * 🔑 ADR-957 §3.30 — the DRAFT of a gesture in progress is UI state too: outside the reducer, never a step, painted
 *   only by the player (`usePaintedTimeline`), never by the recipe, cover, checks or export (`useEditedTimeline`).
 *
 * @module components/video-composer/editor/use-layer-edits
 */

import { useCallback, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';

import type { History } from '@/lib/history/edit-history';
import {
  appliedLayer,
  applyLayerEdit,
  applyVisibleLayerEdit,
  createCanvasTextMeasure,
  EMPTY_LAYER_EDITS,
  layerEditKey,
  layerEditsStep,
  removeLayerEdit,
  withLayerEdits,
  withLayerTextHidden,
  type LayerEdit,
  type LayerEditsDocument,
  type LayerEditView,
  type TimelineLayer,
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
  | {
      readonly type: 'edit';
      readonly key: string;
      readonly patch: LayerEdit;
      /** What the edit is judged against: with it, a change nobody can see is NOT a change (`applyVisibleLayerEdit`). */
      readonly view?: LayerEditView;
    }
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
      return withDoc(state, action.view
        ? applyVisibleLayerEdit(state.doc, action.key, action.patch, action.view)
        : applyLayerEdit(state.doc, action.key, action.patch));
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

/**
 * ADR-957 §3.30 — the change a gesture in progress proposes (`GestureFrame.edit`), for the PICTURE only: never in the
 * document, never a step. Replaced whole on every move, `null` when the gesture ends however it ends. Painted through
 * the SAME road as its commit (`applyLayerEdit` → `withLayerEdits` on the source), never patched onto the edited layer.
 */
export interface LayerEditDraft {
  readonly key: string;
  readonly patch: LayerEdit;
}

export interface LayerEditsController {
  readonly state: LayerEditsState;
  /** The gesture's live change, painted but not recorded (`usePaintedTimeline`); `null` outside a gesture. */
  readonly draft: LayerEditDraft | null;
  /** Sets (each move) or clears (`null`, the gesture's end) the draft. Selecting another layer clears it too. */
  readonly preview: (draft: LayerEditDraft | null) => void;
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
 * The view an edit is judged against, read at EVENT time (a getter, never a snapshot). Written at COMMIT
 * (`useLayoutEffect`), never during render: a render React discards (concurrent) would otherwise leave a source no one
 * sees. 🔑 Invariant (ADR-957 §3.30): at every event this source is the one the document is BOUND to — this effect
 * and the recipe's re-binding of a rebuilt source (`useRebaseOnSourceChange`, which never reads the view) both close
 * in the SAME commit, synchronously and before paint, so no pointer or key event falls between them.
 * No source ⇒ no view ⇒ every change is a step (a surface that edits layers alone, a test).
 */
function useLayerEditView(source: VideoTimeline | undefined): RefObject<LayerEditView | null> {
  const view = useRef<LayerEditView | null>(null);
  useLayoutEffect(() => {
    view.current = source ? { timeline: source, measure: lazyTextMeasure(source) } : null;
  }, [source]);
  return view;
}

/**
 * The frame-edit state, recording into `history` — the editor's ONE history. Without one (a surface that edits layers
 * alone, a test) it records into a history of its own. With `source` (the timeline BEFORE the layer edits) an edit
 * that changes nothing on screen records no step (`applyVisibleLayerEdit`).
 */
export function useLayerEdits(
  history?: EditorHistoryController,
  initialDoc?: LayerEditsDocument,
  source?: VideoTimeline,
): LayerEditsController {
  const own = useEditorHistory();
  const owner = history ?? own;
  const { record, undo, redo } = owner;
  const [state, setState] = useState(() => initialLayerEditsState(initialDoc));
  const view = useLayerEditView(source);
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
  const edit = useCallback((key: string, patch: LayerEdit) => {
    const now = view.current;
    dispatch(now ? { type: 'edit', key, patch, view: now } : { type: 'edit', key, patch });
  }, [dispatch, view]);
  const reset = useCallback((key: string) => dispatch({ type: 'reset', key }), [dispatch]);
  const [draft, setDraft] = useState<LayerEditDraft | null>(null);
  // A new selection ends any gesture's preview: a draft never outlives the layer it was drawn for.
  const select = useCallback((key: string | null) => {
    setDraft(null);
    dispatch({ type: 'select', key });
  }, [dispatch]);
  const startTyping = useCallback((key: string) => dispatch({ type: 'type-start', key }), [dispatch]);
  const endTyping = useCallback(() => dispatch({ type: 'type-end' }), [dispatch]);
  const restore = useCallback((doc: LayerEditsDocument) => dispatch({ type: 'restore', doc }), [dispatch]);
  return useMemo(
    () => ({ state, draft, history: owner.history, edit, reset, select, startTyping, endTyping, undo, redo, restore, preview: setDraft }),
    [state, draft, owner.history, edit, reset, select, startTyping, endTyping, undo, redo, restore],
  );
}

/**
 * A text measurer in the painter's font string, created on the FIRST measurement only: with nothing to measure the
 * server render never asks for a canvas. The same CODE for the edited, the painted and the judging view: one instance
 * per source identity.
 * (No observable change from the ref it replaces: its only caller, `autoHeightBox`, always passes the family.)
 */
function lazyTextMeasure(source: VideoTimeline): TimelineTextMeasure {
  let measurer: TimelineTextMeasure | null = null;
  return (text, fontPx, fontWeight, fontFamily) => {
    measurer ??= createCanvasTextMeasure(source.fontFamily);
    return measurer(text, fontPx, fontWeight, fontFamily);
  };
}

function useLazyTextMeasure(source: VideoTimeline): TimelineTextMeasure {
  return useMemo(() => lazyTextMeasure(source), [source]);
}

/**
 * The source with the person's layer edits — the FIRST step of the editor's one timeline (before transitions and
 * audio). Settled edits only: a gesture's draft never reaches it (recipe · cover · checks · export read from here).
 */
export function useEditedTimeline(source: VideoTimeline, doc: LayerEditsDocument): VideoTimeline {
  const measure = useLazyTextMeasure(source);
  return useMemo(() => withLayerEdits(source, doc, measure), [source, doc, measure]);
}

/** `timeline` with the layer of `key` swapped for `next`; every other chapter, scene and layer kept by reference. */
function withLayerReplaced(timeline: VideoTimeline, key: string, next: TimelineLayer): VideoTimeline {
  let found = false;
  const chapters = timeline.chapters.map((chapter) => ({
    ...chapter,
    scenes: chapter.scenes.map((scene) => {
      if (!scene.layers.some((layer) => layerEditKey(scene.id, layer.id) === key)) return scene;
      found = true;
      return { ...scene, layers: scene.layers.map((layer) => (layerEditKey(scene.id, layer.id) === key ? next : layer)) };
    }),
  }));
  return found ? { ...timeline, chapters } : timeline;
}

/**
 * The draft through the SAME road as its commit (ADR-957 §3.30): `applyLayerEdit` on the stored edit of that key, then
 * `withLayerEdits` on the SOURCE — a document of ONE key, so only that layer is edited. Patching the already edited
 * layer of `display` instead would run K7 and `clampPlacedBox` twice now that the document keeps the raw placement
 * (Δ5-Β) ⇒ the picture under the pointer ≠ the commit ⇒ a jump on release.
 */
function withLayerDraft(
  display: VideoTimeline,
  source: VideoTimeline,
  doc: LayerEditsDocument,
  draft: LayerEditDraft,
  measure: TimelineTextMeasure,
): VideoTimeline {
  const stored = doc.edits[draft.key];
  const single = applyLayerEdit({ ...doc, edits: stored ? { [draft.key]: stored } : {} }, draft.key, draft.patch);
  const layer = appliedLayer({ timeline: source, measure }, draft.key, single.edits[draft.key]);
  return layer ? withLayerReplaced(display, draft.key, layer) : display;
}

/** What `usePaintedTimeline` paints from: the editor's source and its settled layer-edits document. */
export interface PaintedTimelineInput {
  /** The timeline the player shows without a gesture (`captions.displayTimeline`). */
  readonly display: VideoTimeline;
  /** The source BEFORE the layer edits — the input of `useEditedTimeline`. */
  readonly source: VideoTimeline;
  readonly doc: LayerEditsDocument;
  readonly typingKey: string | null;
  readonly draft: LayerEditDraft | null;
}

/**
 * PREVIEW ONLY (ADR-957 §3.30): what the player paints — `display` with the gesture's draft on top (through the same
 * road as its commit, `withLayerDraft`, so the release does not jump) and the text being typed hidden. No draft and
 * nothing typed ⇒ `display` itself. Only the player engine reads this; the frame overlay keeps hit-testing and
 * snapping `display`.
 */
export function usePaintedTimeline({ display, source, doc, typingKey, draft }: PaintedTimelineInput): VideoTimeline {
  const measure = useLazyTextMeasure(source);
  return useMemo(() => {
    const drafted = draft ? withLayerDraft(display, source, doc, draft, measure) : display;
    return withLayerTextHidden(drafted, typingKey);
  }, [display, source, doc, typingKey, draft, measure]);
}
