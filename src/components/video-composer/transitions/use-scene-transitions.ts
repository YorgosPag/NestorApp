'use client';

/**
 * ADR-957 §3.21 Κ1β — the editor's scene transitions: overrides per scene id over the source timeline, applied by THE
 * pure function (`withSceneTransitions`). The resulting timeline goes on to the audio settings and from there to the
 * player, the preflight and the export — one timeline, like the audio panel (§3.19).
 *
 * §3.31 (Κ5 Φ2):
 * 🔑 Δ1 — every change is ONE step of the editor's ONE history (`transitionsStep`): Ctrl+Z undoes a transition like a
 *   moved text box (Premiere · CapCut). Undo/redo restore through the `transitions` handler and never record.
 * 🔑 The overrides are exposed (the recipe stores them) and can be seeded (`initial`, read on mount only) and replaced
 *   without a step (`restore` — a rebuilt source re-binds them, which is not an edit of the person).
 * 🔑 Read and written at EVENT time (a ref mirrors the state), like the audio and the layer edits.
 *
 * @module components/video-composer/transitions/use-scene-transitions
 */

import { useCallback, useMemo, useRef, useState } from 'react';

import {
  transitionForAll,
  transitionsStep,
  withSceneTransitions,
  type SceneTransition,
  type SceneTransitionOverrides,
  type VideoTimeline,
} from '@/lib/media/video-composer';

import { useEditorStepHandler, type EditorHistoryController } from '../editor/use-editor-history';

export interface SceneTransitionsControl {
  /** The source with the editor's transitions. */
  readonly timeline: VideoTimeline;
  /** The editor's overrides, per scene id (what the recipe stores). */
  readonly overrides: SceneTransitionOverrides;
  readonly setTransition: (sceneId: string, transition: SceneTransition) => void;
  readonly applyToAll: (transition: SceneTransition) => void;
  /** Replaces the overrides WITHOUT a history step (a re-binding, not an edit). */
  readonly restore: (overrides: SceneTransitionOverrides) => void;
}

const NO_OVERRIDES: SceneTransitionOverrides = {};

export function useSceneTransitions(
  source: VideoTimeline,
  history: EditorHistoryController,
  initial: SceneTransitionOverrides = NO_OVERRIDES,
): SceneTransitionsControl {
  const [overrides, setOverrides] = useState<SceneTransitionOverrides>(initial);
  const current = useRef(overrides);
  const restore = useCallback((next: SceneTransitionOverrides) => {
    current.current = next;
    setOverrides(next);
  }, []);
  const { record } = history;
  const change = useCallback((next: SceneTransitionOverrides) => {
    const before = current.current;
    restore(next);
    record(transitionsStep(before, next));
  }, [record, restore]);
  useEditorStepHandler(history, 'transitions', (stored) => restore(stored.overrides));
  const timeline = useMemo(() => withSceneTransitions(source, overrides), [source, overrides]);
  const setTransition = useCallback((sceneId: string, transition: SceneTransition) => {
    change({ ...current.current, [sceneId]: transition });
  }, [change]);
  const applyToAll = useCallback((transition: SceneTransition) => {
    change(transitionForAll(source, transition));
  }, [change, source]);
  return { timeline, overrides, setTransition, applyToAll, restore };
}
