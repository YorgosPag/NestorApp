/**
 * ADR-957 Κ5 — binding a stored recipe to the timeline AS IT IS NOW (the builders regenerate it on every open).
 *
 * For every edit (layer edit · scene transition), by its basis (`recipe-basis.ts`):
 *   1. the scene at the stored id still shows the same thing ⇒ the edit stays where it was;
 *   2. otherwise, EXACTLY ONE scene shows it ⇒ the edit FOLLOWS it (a reordered gallery keeps every edit on its photo);
 *   3. none, or several (the same photo twice: no honest choice) ⇒ the edit is STALE: not applied, reported, kept.
 *   A layer edit also needs its layer to show what it showed (same text · same picture), else it is stale too.
 * Two edits reaching the same target: the one already there keeps it, the newcomer is stale (`conflict`).
 *
 * 🔑 Stale edits are KEPT with their original basis (never deleted behind the person's back): if the photo comes back,
 *   the next binding applies them again. Only the person removes them.
 * 🔑 Pure and deterministic: same timeline + sources + recipe ⇒ same result (keys walked in sorted order).
 *
 * @module lib/media/video-composer/recipe/bind-recipe
 */

import type { TimelineAssetSources } from '../load-timeline-assets';
import { EMPTY_LAYER_EDITS, layerEditKey, type LayerEdit, type LayerEditsDocument } from '../layer-edits';
import type { SceneTransitionOverrides } from '../scene-transition-settings';
import type { SceneTransition, TimelineScene, VideoTimeline } from '../timeline-types';
import { layerBasis, sceneBasis, type LayerEditBasis, type RecipeBases, type SceneBasis } from './recipe-basis';

export type StaleReason = 'no-basis' | 'scene-missing' | 'scene-ambiguous' | 'source-changed' | 'conflict';

export type StaleRecipeEdit =
  | { readonly kind: 'layer'; readonly key: string; readonly reason: StaleReason; readonly edit: LayerEdit; readonly basis?: LayerEditBasis }
  | { readonly kind: 'transition'; readonly sceneId: string; readonly reason: StaleReason; readonly transition: SceneTransition; readonly basis?: SceneBasis };

export interface RecipeBinding {
  /** The edits that apply, keyed to the timeline as it is now. */
  readonly layerEdits: LayerEditsDocument;
  readonly transitions: SceneTransitionOverrides;
  /** Not applied — reported to the person and carried in the recipe until removed. */
  readonly stale: readonly StaleRecipeEdit[];
  /** The bases of the applied edits, keyed by their NEW keys (what the next save records). */
  readonly bases: RecipeBases;
}

interface TimelineIndex {
  readonly scenes: ReadonlyMap<string, TimelineScene>;
  readonly byBasis: ReadonlyMap<SceneBasis, readonly string[]>;
  readonly sources: TimelineAssetSources;
}

function indexTimeline(timeline: VideoTimeline, sources: TimelineAssetSources): TimelineIndex {
  const scenes = new Map<string, TimelineScene>();
  const byBasis = new Map<SceneBasis, string[]>();
  for (const scene of timeline.chapters.flatMap((chapter) => chapter.scenes)) {
    scenes.set(scene.id, scene);
    const basis = sceneBasis(scene, sources);
    byBasis.set(basis, [...(byBasis.get(basis) ?? []), scene.id]);
  }
  return { scenes, byBasis, sources };
}

type SceneTarget = { readonly sceneId: string } | { readonly reason: 'scene-missing' | 'scene-ambiguous' };

/** Where a scene basis lives now: in place, else the ONE scene that shows it. */
function resolveScene(index: TimelineIndex, storedId: string, basis: SceneBasis): SceneTarget {
  const inPlace = index.scenes.get(storedId);
  if (inPlace && sceneBasis(inPlace, index.sources) === basis) return { sceneId: storedId };
  const holders = index.byBasis.get(basis) ?? [];
  if (holders.length === 1) return { sceneId: holders[0] };
  return { reason: holders.length === 0 ? 'scene-missing' : 'scene-ambiguous' };
}

/** `sceneId/layerId` → its parts; the ids the builders write carry no `/`, so the first `/` splits them. */
function splitLayerKey(key: string): { readonly sceneId: string; readonly layerId: string } | null {
  const at = key.indexOf('/');
  return at > 0 && at < key.length - 1 ? { sceneId: key.slice(0, at), layerId: key.slice(at + 1) } : null;
}

type LayerTarget =
  | { readonly key: string; readonly basis: LayerEditBasis }
  | { readonly reason: StaleReason };

function resolveLayer(index: TimelineIndex, key: string, basis: LayerEditBasis | undefined): LayerTarget {
  const parts = splitLayerKey(key);
  if (!basis || !parts) return { reason: 'no-basis' };
  const scene = resolveScene(index, parts.sceneId, basis.scene);
  if (!('sceneId' in scene)) return scene;
  const layer = index.scenes.get(scene.sceneId)?.layers.find((candidate) => candidate.id === parts.layerId);
  if (!layer || layerBasis(layer, index.sources) !== basis.layer) return { reason: 'source-changed' };
  return { key: layerEditKey(scene.sceneId, parts.layerId), basis };
}

function bindLayerEdits(index: TimelineIndex, doc: LayerEditsDocument, bases: RecipeBases) {
  const edits: Record<string, LayerEdit> = {};
  const layers: Record<string, LayerEditBasis> = {};
  const stale: StaleRecipeEdit[] = [];
  for (const key of Object.keys(doc.edits).sort()) {
    const edit = doc.edits[key];
    const stored = bases.layers[key];
    const target = resolveLayer(index, key, stored);
    const staleAs = (reason: StaleReason): StaleRecipeEdit =>
      ({ kind: 'layer', key, reason, edit, ...(stored ? { basis: stored } : {}) });
    if ('reason' in target) { stale.push(staleAs(target.reason)); continue; }
    if (edits[target.key]) { stale.push(staleAs('conflict')); continue; }
    edits[target.key] = edit;
    layers[target.key] = target.basis;
  }
  return { doc: { ...EMPTY_LAYER_EDITS, edits }, layers, stale };
}

type TransitionTarget =
  | { readonly sceneId: string; readonly basis: SceneBasis }
  | { readonly reason: StaleReason };

function resolveTransition(index: TimelineIndex, sceneId: string, basis: SceneBasis | undefined): TransitionTarget {
  if (basis === undefined) return { reason: 'no-basis' };
  const target = resolveScene(index, sceneId, basis);
  return 'sceneId' in target ? { sceneId: target.sceneId, basis } : target;
}

function bindTransitions(index: TimelineIndex, overrides: SceneTransitionOverrides, bases: RecipeBases) {
  const transitions: Record<string, SceneTransition> = {};
  const scenes: Record<string, SceneBasis> = {};
  const stale: StaleRecipeEdit[] = [];
  for (const sceneId of Object.keys(overrides).sort()) {
    const transition = overrides[sceneId];
    const stored = bases.scenes[sceneId];
    const target = resolveTransition(index, sceneId, stored);
    const staleAs = (reason: StaleReason): StaleRecipeEdit =>
      ({ kind: 'transition', sceneId, reason, transition, ...(stored !== undefined ? { basis: stored } : {}) });
    if ('reason' in target) { stale.push(staleAs(target.reason)); continue; }
    if (transitions[target.sceneId]) { stale.push(staleAs('conflict')); continue; }
    transitions[target.sceneId] = transition;
    scenes[target.sceneId] = target.basis;
  }
  return { transitions, scenes, stale };
}

/** The recipe's edits bound to `timeline` (the UNEDITED source the builders produced) and its asset map. */
export function bindRecipeEdits(
  timeline: VideoTimeline,
  sources: TimelineAssetSources,
  recipe: { readonly layerEdits: LayerEditsDocument; readonly transitions: SceneTransitionOverrides; readonly bases: RecipeBases },
): RecipeBinding {
  const index = indexTimeline(timeline, sources);
  const layers = bindLayerEdits(index, recipe.layerEdits, recipe.bases);
  const scenes = bindTransitions(index, recipe.transitions, recipe.bases);
  return {
    layerEdits: layers.doc,
    transitions: scenes.transitions,
    stale: [...layers.stale, ...scenes.stale],
    bases: { layers: layers.layers, scenes: scenes.scenes },
  };
}
