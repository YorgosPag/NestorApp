'use client';

/**
 * ADR-957 §3.27 · §3.19 · §3.31 — the ONE owner of the video editor's undo/redo history. Every kind of edit (layers ·
 * audio · scene transitions · discarding a stale recipe edit) records its steps HERE, so Ctrl+Z undoes the last thing the person did, whatever panel it
 * came from (Premiere · CapCut · Figma). Never a second history per panel.
 *
 * 🔑 The owner knows no domain: a step is a `VideoEditorHistoryState` pair (`editor-history`), and applying a stored
 *   state goes through the handler its kind REGISTERED (`useEditorStepHandler`). That is what lets the layer edits and
 *   the audio both depend on the owner without the owner depending on them (no circular wiring in the workspace).
 * 🔑 Read and written at EVENT time (a ref mirrors the state): two steps recorded in the same event both land, and an
 *   undo right after a record sees it.
 * 🔑 A stored state whose kind has no handler is NOT applied and the history does NOT move — undo never desyncs the
 *   stack from the screen.
 * 🔑 A handler restores state, it never records: restoring is not a new edit.
 *
 * @module components/video-composer/editor/use-editor-history
 */

import { useCallback, useMemo, useRef, useState, type MutableRefObject } from 'react';

import {
  canRedo,
  canUndo,
  emptyHistory,
  recordHistory,
  redoHistory,
  undoHistory,
  type History,
} from '@/lib/history/edit-history';
import {
  applyEditorStep,
  type VideoEditorHistoryEntry,
  type VideoEditorHistoryKind,
  type VideoEditorHistoryState,
  type VideoEditorStepHandlers,
} from '@/lib/media/video-composer';

export type EditorStepRegistry = Partial<VideoEditorStepHandlers>;

export interface EditorHistoryController {
  readonly history: History<VideoEditorHistoryState>;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** Records ONE step; `null` (nothing changed) records nothing. */
  readonly record: (entry: VideoEditorHistoryEntry | null) => void;
  readonly undo: () => void;
  readonly redo: () => void;
  /**
   * §3.31 Δ3 — rewrites every stored step at once (the source was rebuilt: the steps are re-bound to it). Never records,
   * never applies: the stack keeps its shape, only what its states point at moves.
   */
  readonly transform: (rewrite: (history: History<VideoEditorHistoryState>) => History<VideoEditorHistoryState>) => void;
  /** Where each kind registers its handler — through `useEditorStepHandler`, never written directly. */
  readonly handlers: MutableRefObject<EditorStepRegistry>;
}

/**
 * Applies `state` through the registered handler of its kind; `false` ⇒ no handler for that kind (nothing applied).
 * Lists every kind: a new kind that is not wired here does not compile (`VideoEditorStepHandlers` is exhaustive).
 */
export function applyRegisteredStep(state: VideoEditorHistoryState, registry: EditorStepRegistry): boolean {
  let applied = true;
  const missing = () => {
    applied = false;
  };
  applyEditorStep(state, {
    'layer-edits': registry['layer-edits'] ?? missing,
    audio: registry.audio ?? missing,
    transitions: registry.transitions ?? missing,
    'recipe-stale': registry['recipe-stale'] ?? missing,
  });
  return applied;
}

export function useEditorHistory(): EditorHistoryController {
  const [history, setHistory] = useState(() => emptyHistory<VideoEditorHistoryState>());
  const latest = useRef(history);
  const handlers = useRef<EditorStepRegistry>({});
  const commit = useCallback((next: History<VideoEditorHistoryState>) => {
    latest.current = next;
    setHistory(next);
  }, []);
  const record = useCallback((entry: VideoEditorHistoryEntry | null) => {
    if (entry) commit(recordHistory(latest.current, entry));
  }, [commit]);
  const move = useCallback((direction: 'undo' | 'redo') => {
    const step = direction === 'undo' ? undoHistory(latest.current) : redoHistory(latest.current);
    if (!step.apply || !applyRegisteredStep(step.apply, handlers.current)) return;
    commit(step.history);
  }, [commit]);
  const undo = useCallback(() => move('undo'), [move]);
  const redo = useCallback(() => move('redo'), [move]);
  const transform = useCallback(
    (rewrite: (current: History<VideoEditorHistoryState>) => History<VideoEditorHistoryState>) => commit(rewrite(latest.current)),
    [commit],
  );
  return useMemo(
    () => ({ history, canUndo: canUndo(history), canRedo: canRedo(history), record, undo, redo, transform, handlers }),
    [history, record, undo, redo, transform],
  );
}

/**
 * Registers what applying a stored state of `kind` means. The latest handler is read at undo time (a ref, refreshed on
 * every render), so it never closes over a stale render.
 */
export function useEditorStepHandler<K extends VideoEditorHistoryKind>(
  history: EditorHistoryController,
  kind: K,
  handler: VideoEditorStepHandlers[K],
): void {
  history.handlers.current[kind] = handler;
}
