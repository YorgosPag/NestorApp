'use client';

/**
 * ADR-957 §3.31 (Κ5 Φ2) — the editor driven by its host's RECIPE: seeded from a stored one, reporting the new one after
 * every step, and carrying the person's edits across a rebuilt source.
 *
 * 🔑 Uncontrolled with an initial value (React `defaultValue`): `initial` is read on MOUNT only. Another recipe (another
 *   aspect · language · mode — Ε2) is another document ⇒ the host remounts with a `key`.
 * 🔑 No second applier: the seed BINDS the recipe (`bindRecipeEdits`) and hands each part to its own hook; the editor's
 *   own chain (layer edits → transitions → audio) then applies it — the order `applyVideoRecipe` follows (anchor 1).
 * 🔑 ONE `onChange` per step: the recipe is composed from what is SETTLED (the layer document changes on commit only, the
 *   audio's `settled` does not move while a gesture previews), and reported only when it differs (`dequal`) from the last
 *   one reported or seeded. The seed itself reports nothing.
 * 🔑 Δ3 — a rebuilt source (the listing re-renders when its QR arrives) re-binds the edits AND every state of the undo
 *   history (`rebaseRecipe` · `rebaseEditorHistory`): an edit follows its photo; what can no longer be placed
 *   becomes stale — kept, shown in the preflight, never moved to another layer.
 * 🔑 Δ2 — discarding a stale edit is ONE step of the ONE history (`recipeStaleStep`): undoable, no confirmation dialog.
 * 🔑 The cover picked by hand is stored with the scene it shows (`anchorPoster`) and re-bound with the edits: it follows
 *   its photo, or goes stale (the best suggestion is the cover again; the stored pick is kept and reported). Picking a
 *   cover stays OUTSIDE the undo history (§3.31 Δ3 of the cover plan).
 *
 * @module components/video-composer/editor/use-editor-recipe
 */

import { dequal } from 'dequal';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import {
  anchorPoster,
  bindRecipeEdits,
  composeVideoRecipe,
  EMPTY_RECIPE_EDITS,
  EMPTY_TIMELINE_AUDIO,
  mergeStale,
  rebaseEditorHistory,
  rebaseRecipe,
  recipeStaleStep,
  type LayerEditsDocument,
  type RecipeEdits,
  type RecipeSource,
  type SceneTransitionOverrides,
  type StaleRecipeEdit,
  type TimelineAssetSources,
  type TimelineAudio,
  type VideoRecipe,
  type VideoTimeline,
} from '@/lib/media/video-composer';

import type { PosterFrame } from '@/hooks/media/usePosterFrame';

import { useSceneTransitions } from '../transitions/use-scene-transitions';
import { useEditorStepHandler, type EditorHistoryController } from './use-editor-history';
import { useEditedTimeline, useLayerEdits } from './use-layer-edits';

/** What a host gives the editor to make it a persistent document (absent ⇒ the editor forgets on close, as before). */
export interface EditorRecipeOptions {
  /** The stored recipe, already read (`readVideoRecipe` → `ok`); `null` ⇒ a fresh start. Read on mount only. */
  readonly initial: VideoRecipe | null;
  /** The builder's asset map of this timeline — what the bases of the edits are read through. */
  readonly sources: TimelineAssetSources;
  /** ONE call per completed step, with the whole recipe to store. */
  readonly onChange: (recipe: VideoRecipe) => void;
}

/** What each part of the editor starts from. */
export interface EditorRecipeSeed {
  readonly edits: RecipeEdits;
  readonly audio: TimelineAudio;
  readonly posterFrame: number | null;
}

const NO_SOURCES: TimelineAssetSources = {};

const EMPTY_SEED: EditorRecipeSeed = { edits: EMPTY_RECIPE_EDITS, audio: EMPTY_TIMELINE_AUDIO, posterFrame: null };

/** The stored recipe bound to `source` — what the editor mounts with. Pure. */
export function seedEditorRecipe(source: VideoTimeline, options: EditorRecipeOptions | undefined): EditorRecipeSeed {
  const recipe = options?.initial;
  if (!options || !recipe) return EMPTY_SEED;
  const binding = bindRecipeEdits(source, options.sources, recipe);
  return {
    edits: { layerEdits: binding.layerEdits, transitions: binding.transitions, stale: binding.stale },
    audio: recipe.audio,
    posterFrame: binding.posterFrame,
  };
}

export interface RecipeStaleControl {
  readonly stale: readonly StaleRecipeEdit[];
  /** Removes `entry` — ONE undoable step. */
  readonly discard: (entry: StaleRecipeEdit) => void;
  /** Replaces the list WITHOUT a step (a re-binding, not an edit). */
  readonly restore: (stale: readonly StaleRecipeEdit[]) => void;
}

/** The stale recipe edits: shown in the preflight, carried in every saved recipe, removed only by the person. */
export function useRecipeStale(history: EditorHistoryController, initial: readonly StaleRecipeEdit[]): RecipeStaleControl {
  const [stale, setStale] = useState(initial);
  const current = useRef(stale);
  const restore = useCallback((next: readonly StaleRecipeEdit[]) => {
    current.current = next;
    setStale(next);
  }, []);
  const { record } = history;
  const discard = useCallback((entry: StaleRecipeEdit) => {
    const before = current.current;
    const after = before.filter((item) => item !== entry);
    if (after.length === before.length) return;
    restore(after);
    record(recipeStaleStep(before, after));
  }, [record, restore]);
  useEditorStepHandler(history, 'recipe-stale', (stored) => restore(stored.stale));
  return { stale, discard, restore };
}

/** The editor's source-keyed state, read at event time and replaced without a step. */
export interface RecipeEditsHandle {
  readonly layerEdits: LayerEditsDocument;
  readonly transitions: SceneTransitionOverrides;
  readonly stale: readonly StaleRecipeEdit[];
  readonly restore: (edits: RecipeEdits) => void;
}

/**
 * §3.31 — the source-keyed edits (layers · transitions · stale recipe edits), each seeded from the stored recipe bound
 * to this source (`seedEditorRecipe`, read on mount only), and the handle the recipe re-binds them through.
 */
export function useRecipeEdits(source: VideoTimeline, options: EditorRecipeOptions | undefined, history: EditorHistoryController) {
  const [seed] = useState(() => seedEditorRecipe(source, options));
  const layerEdits = useLayerEdits(history, seed.edits.layerEdits, source);
  const transitions = useSceneTransitions(useEditedTimeline(source, layerEdits.state.doc), history, seed.edits.transitions);
  const stale = useRecipeStale(history, seed.edits.stale);
  const { restore: restoreDoc, state: { doc } } = layerEdits;
  const { restore: restoreTransitions, overrides } = transitions;
  const { restore: restoreStale } = stale;
  const handle = useMemo<RecipeEditsHandle>(() => ({
    layerEdits: doc, transitions: overrides, stale: stale.stale,
    restore: (edits: RecipeEdits) => {
      restoreDoc(edits.layerEdits);
      restoreTransitions(edits.transitions);
      restoreStale(edits.stale);
    },
  }), [doc, overrides, stale.stale, restoreDoc, restoreTransitions, restoreStale]);
  return { seed, layerEdits, transitions, stale, handle };
}

/** The cover picked by hand, as the recipe reads it and re-binds it. */
export type EditorPosterPick = Pick<PosterFrame, 'pickedFrame' | 'choose' | 'release'>;

/** The re-bound cover on screen: the same frame ⇒ nothing; another ⇒ picked there; stale ⇒ released. */
function applyRebasedPoster(poster: EditorPosterPick, frame: number | null): void {
  if (frame === poster.pickedFrame) return;
  if (frame === null) poster.release();
  else void poster.choose(frame);
}

/**
 * Δ3 — when the source is rebuilt, the edits and the whole undo history are re-bound to it, before paint. Returns the
 * source the edits are bound to NOW: for the one render between a rebuild and its re-binding it is the OLD one, and
 * nothing may compose a recipe then (old keys recorded with the new source's bases = the silent misplacement Κ5 forbids).
 */
function useRebaseOnSourceChange(
  source: RecipeSource,
  handle: RecipeEditsHandle,
  poster: EditorPosterPick,
  history: EditorHistoryController,
  enabled: boolean,
): RecipeSource {
  const [bound, setBound] = useState(source);
  const latest = useRef({ handle, poster });
  latest.current = { handle, poster };
  useLayoutEffect(() => {
    const from = bound;
    if (from.timeline === source.timeline && from.sources === source.sources) return;
    // No recipe ⇒ nothing is kept after close: the editor behaves as before Κ5 (no re-binding).
    if (!enabled) {
      setBound(source);
      return;
    }
    const { handle: now, poster: cover } = latest.current;
    const { edits, posterFrame } = rebaseRecipe(from, source, now, cover.pickedFrame);
    let lost: readonly StaleRecipeEdit[] = [];
    history.transform((stack) => {
      const rebased = rebaseEditorHistory(from, source, stack);
      lost = rebased.stale;
      return rebased.history;
    });
    const next = { ...edits, stale: mergeStale(edits.stale, lost) };
    // The same edits under the same keys (a rebuild that changed nothing they point at) ⇒ no state churn.
    if (!dequal(next, { layerEdits: now.layerEdits, transitions: now.transitions, stale: now.stale })) now.restore(next);
    applyRebasedPoster(cover, posterFrame);
    setBound(source);
  }, [bound, source, history, enabled]);
  return bound;
}

/** Reports the composed recipe when it differs from the last one reported or seeded — never on mount. */
function useReportRecipe(recipe: VideoRecipe | null, onChange: ((recipe: VideoRecipe) => void) | undefined): void {
  const reported = useRef(recipe);
  const report = useRef(onChange);
  report.current = onChange;
  useEffect(() => {
    if (recipe === null || dequal(recipe, reported.current)) return;
    reported.current = recipe;
    report.current?.(recipe);
  }, [recipe]);
}

export interface EditorRecipeInput {
  readonly source: VideoTimeline;
  readonly options: EditorRecipeOptions | undefined;
  readonly edits: RecipeEditsHandle;
  /** The audio at the last step boundary (`useAudioEdits().settled`). */
  readonly audio: TimelineAudio;
  /** The cover (`usePosterFrame()`): its hand-picked frame, and how a re-binding moves or releases it. */
  readonly poster: EditorPosterPick;
  readonly history: EditorHistoryController;
}

/** Wires the recipe: re-binding on a rebuilt source, and ONE report per step. No options ⇒ does nothing. */
export function useEditorRecipe(input: EditorRecipeInput): void {
  const { source: timeline, options, edits, audio, poster, history } = input;
  const posterFrame = poster.pickedFrame;
  const sources = options?.sources ?? NO_SOURCES;
  const source = useMemo<RecipeSource>(() => ({ timeline, sources }), [timeline, sources]);
  const bound = useRebaseOnSourceChange(source, edits, poster, history, options !== undefined);
  const { layerEdits, transitions, stale } = edits;
  const recipe = useMemo(
    () => (options && bound === source
      ? composeVideoRecipe(timeline, sources, {
        layerEdits, transitions, audio, stale,
        ...(posterFrame !== null ? { poster: anchorPoster(timeline, sources, posterFrame) } : {}),
      })
      : null),
    [options, bound, source, timeline, sources, layerEdits, transitions, audio, stale, posterFrame],
  );
  useReportRecipe(recipe, options?.onChange);
}
