/**
 * ADR-957 §3.31 Κ5 Φ2 (Δ3) — the editor's edits carried across a REBUILT source while the editor is open (the listing
 * re-renders its timeline when the QR arrives · the UI language changes): what was bound to the old source is
 * recorded with its bases there, then bound to the new one — the SAME two steps a save and a reopen take
 * (`composeVideoRecipe` → `bindRecipeEdits`). No third rule: an edit follows its photo, or goes stale, exactly as on reopen.
 *
 * 🔑 Applied to the editor's state AND to every state its undo history stores (the way Google Docs / Figma transform
 *   their history against a change): an undo after the rebuild lands on the same photo, never on the old position.
 * 🔑 Nothing is lost: an edit a stored snapshot can no longer place leaves that snapshot and joins the stale list —
 *   where the person sees it and decides — instead of staying under a key that now names another layer.
 *
 * Pure.
 *
 * @module lib/media/video-composer/recipe/rebase-recipe
 */

import type { History, HistoryEntry } from '@/lib/history/edit-history';
import { EMPTY_TIMELINE_AUDIO } from '../audio/audio-edit';
import type { VideoEditorHistoryState } from '../editor-history';
import { EMPTY_LAYER_EDITS, type LayerEditsDocument } from '../layer-edits';
import type { TimelineAssetSources } from '../load-timeline-assets';
import type { SceneTransitionOverrides } from '../scene-transition-settings';
import type { VideoTimeline } from '../timeline-types';
import { bindRecipeEdits, type StaleRecipeEdit } from './bind-recipe';
import { composeVideoRecipe } from './video-recipe';

/** One source of a timeline: what the builders produced and the asset map the bases are read through. */
export interface RecipeSource {
  readonly timeline: VideoTimeline;
  readonly sources: TimelineAssetSources;
}

/** The part of the editor's state that is keyed by the source (layer and scene ids). */
export interface RecipeEdits {
  readonly layerEdits: LayerEditsDocument;
  readonly transitions: SceneTransitionOverrides;
  readonly stale: readonly StaleRecipeEdit[];
}

const NO_TRANSITIONS: SceneTransitionOverrides = {};

export const EMPTY_RECIPE_EDITS: RecipeEdits = { layerEdits: EMPTY_LAYER_EDITS, transitions: NO_TRANSITIONS, stale: [] };

/** `edits`, bound to `from`, re-bound to `to`. Same source ⇒ the SAME object (no spurious change downstream). */
export function rebaseRecipeEdits(from: RecipeSource, to: RecipeSource, edits: RecipeEdits): RecipeEdits {
  if (from.timeline === to.timeline && from.sources === to.sources) return edits;
  const recipe = composeVideoRecipe(from.timeline, from.sources, { ...edits, audio: EMPTY_TIMELINE_AUDIO });
  const binding = bindRecipeEdits(to.timeline, to.sources, recipe);
  return { layerEdits: binding.layerEdits, transitions: binding.transitions, stale: binding.stale };
}

/** The identity of a stale entry: its kind and its ORIGINAL key — the same edit stale twice is reported once. */
function staleId(entry: StaleRecipeEdit): string {
  return entry.kind === 'layer' ? `layer:${entry.key}` : `transition:${entry.sceneId}`;
}

/** `current` plus every entry of `more` it does not already hold (first one wins, order kept). */
export function mergeStale(current: readonly StaleRecipeEdit[], more: readonly StaleRecipeEdit[]): readonly StaleRecipeEdit[] {
  const seen = new Set(current.map(staleId));
  const added = more.filter((entry) => {
    const id = staleId(entry);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  return added.length === 0 ? current : [...current, ...added];
}

/** What a rebase did to the undo history: the transformed stack, and the edits its snapshots could no longer place. */
export interface RebasedHistory {
  readonly history: History<VideoEditorHistoryState>;
  readonly stale: readonly StaleRecipeEdit[];
}

/**
 * One stored state re-bound to `to`; what it could not place goes to `lost`. Audio is not keyed by the source, and
 * a stale list carries its own bases (the next binding re-checks it) ⇒ both are kept as they are.
 */
function rebaseState(from: RecipeSource, to: RecipeSource, state: VideoEditorHistoryState, lost: StaleRecipeEdit[]): VideoEditorHistoryState {
  if (state.kind === 'layer-edits') {
    const rebased = rebaseRecipeEdits(from, to, { ...EMPTY_RECIPE_EDITS, layerEdits: state.doc });
    lost.push(...rebased.stale);
    return { kind: 'layer-edits', doc: rebased.layerEdits };
  }
  if (state.kind === 'transitions') {
    const rebased = rebaseRecipeEdits(from, to, { ...EMPTY_RECIPE_EDITS, transitions: state.overrides });
    lost.push(...rebased.stale);
    return { kind: 'transitions', overrides: rebased.transitions };
  }
  return state;
}

/** §3.31 Δ3 — every state of the undo history re-bound to `to` (Google Docs / Figma transform their history the same way). */
export function rebaseEditorHistory(
  from: RecipeSource,
  to: RecipeSource,
  history: History<VideoEditorHistoryState>,
): RebasedHistory {
  if (from.timeline === to.timeline && from.sources === to.sources) return { history, stale: [] };
  const lost: StaleRecipeEdit[] = [];
  const entry = (item: HistoryEntry<VideoEditorHistoryState>): HistoryEntry<VideoEditorHistoryState> => ({
    before: rebaseState(from, to, item.before, lost),
    after: rebaseState(from, to, item.after, lost),
  });
  return {
    history: { past: history.past.map(entry), future: history.future.map(entry), limit: history.limit },
    stale: mergeStale([], lost),
  };
}
