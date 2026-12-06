/**
 * ADR-957 Κ5 · ADR-956 Δ35/Δ53 — the RECIPE of a video: everything the person changed on top of the timeline the
 * builders generate, as plain JSON. The MP4 may be deleted (Δ53); the recipe is what makes it again with one click.
 *
 * 🔑 What is IN: layer edits · scene transitions · audio · the chosen cover frame · the bases of the edits.
 *   What is NOT: view aids that do not change the exported video (safe-zone overlay · caption visibility in the
 *   preview) — Figma keeps view settings out of the document the same way.
 * 🔑 Versioned, upcast on read (`VIDEO_RECIPE_MIGRATIONS`, the chain of `user-settings-migrations.ts`: index N lifts
 *   version N+1 to N+2). A recipe NEWER than this code is reported as `newer` and must never be overwritten — the
 *   lesson of Premiere 25.6, whose format bump locked projects out of every other 25.x.
 * 🔑 Tolerant like `readLayerEdits`: unknown fields ignored, bad values ⇒ defaults, never a throw.
 *
 * @module lib/media/video-composer/recipe/video-recipe
 */

import { isPlainRecord } from '@/lib/type-guards';
import { EMPTY_TIMELINE_AUDIO, readTimelineAudio } from '../audio/audio-edit';
import type { TimelineAssetSources } from '../load-timeline-assets';
import { EMPTY_LAYER_EDITS, layerEditKey, readLayerEdits, type LayerEdit, type LayerEditsDocument } from '../layer-edits';
import { readSceneTransitionOverrides, type SceneTransitionOverrides } from '../scene-transition-settings';
import type { SceneTransition, TimelineAudio, TimelineScene, VideoTimeline } from '../timeline-types';
import type { VideoRecipePoster } from './bind-poster';
import type { StaleRecipeEdit } from './bind-recipe';
import {
  EMPTY_RECIPE_BASES,
  layerBasis,
  readRecipeBases,
  sceneBasis,
  type LayerEditBasis,
  type RecipeBases,
  type SceneBasis,
} from './recipe-basis';

export const VIDEO_RECIPE_SCHEMA_VERSION = 1;

export interface VideoRecipe {
  readonly schemaVersion: typeof VIDEO_RECIPE_SCHEMA_VERSION;
  readonly layerEdits: LayerEditsDocument;
  readonly transitions: SceneTransitionOverrides;
  readonly audio: TimelineAudio;
  readonly bases: RecipeBases;
  readonly poster?: VideoRecipePoster;
}

export const EMPTY_VIDEO_RECIPE: VideoRecipe = {
  schemaVersion: VIDEO_RECIPE_SCHEMA_VERSION,
  layerEdits: EMPTY_LAYER_EDITS,
  transitions: {},
  audio: EMPTY_TIMELINE_AUDIO,
  bases: EMPTY_RECIPE_BASES,
};

type StoredRecipe = Readonly<Record<string, unknown>>;

/** Index N lifts a stored recipe from version N + 1 to N + 2. Empty while version 1 is the only one. */
const VIDEO_RECIPE_MIGRATIONS: readonly ((stored: StoredRecipe) => StoredRecipe)[] = [];

export type VideoRecipeRead =
  | { readonly status: 'ok'; readonly recipe: VideoRecipe }
  /** Written by NEWER code: show it read-only or ask — never save over it. */
  | { readonly status: 'newer'; readonly schemaVersion: number }
  /** Not a recipe at all (corrupt) — the host decides; nothing is applied. */
  | { readonly status: 'unreadable' };

const isFrameIndex = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

/** §3.31 — the cover and what it shows; a missing or bad anchor is dropped (the cover then reads as «no basis»). */
function readPoster(value: unknown): VideoRecipePoster | undefined {
  if (!isPlainRecord(value) || !isFrameIndex(value.frame)) return undefined;
  const { frame, sceneId, scene, offsetFrames } = value;
  const anchored = typeof sceneId === 'string' && typeof scene === 'string' && isFrameIndex(offsetFrames);
  return anchored ? { frame, sceneId, scene, offsetFrames } : { frame };
}

function upcast(stored: StoredRecipe, from: number): StoredRecipe {
  let doc = stored;
  for (let version = from; version < VIDEO_RECIPE_SCHEMA_VERSION; version++) doc = VIDEO_RECIPE_MIGRATIONS[version - 1](doc);
  return doc;
}

/** A stored recipe → what to do with it. Absent (`undefined` / `null`) ⇒ an empty recipe: nothing was saved yet. */
export function readVideoRecipe(value: unknown): VideoRecipeRead {
  if (value === undefined || value === null) return { status: 'ok', recipe: EMPTY_VIDEO_RECIPE };
  if (!isPlainRecord(value)) return { status: 'unreadable' };
  const version = value.schemaVersion;
  if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1) return { status: 'unreadable' };
  if (version > VIDEO_RECIPE_SCHEMA_VERSION) return { status: 'newer', schemaVersion: version };
  const doc = upcast(value, version);
  const poster = readPoster(doc.poster);
  return {
    status: 'ok',
    recipe: {
      schemaVersion: VIDEO_RECIPE_SCHEMA_VERSION,
      layerEdits: readLayerEdits(doc.layerEdits),
      transitions: readSceneTransitionOverrides(doc.transitions),
      audio: readTimelineAudio(doc.audio),
      bases: readRecipeBases(doc.bases),
      ...(poster ? { poster } : {}),
    },
  };
}

// ── Composing (what the editor saves) ────────────────────────────────────────────────────────────────────────────────

/** What the editor holds — bound to the timeline as it is now — plus the stale edits it carries untouched. */
export interface VideoRecipeState {
  readonly layerEdits: LayerEditsDocument;
  readonly transitions: SceneTransitionOverrides;
  readonly audio: TimelineAudio;
  readonly poster?: VideoRecipePoster;
  readonly stale: readonly StaleRecipeEdit[];
}

function scenesById(timeline: VideoTimeline): ReadonlyMap<string, TimelineScene> {
  return new Map(timeline.chapters.flatMap((chapter) => chapter.scenes).map((scene) => [scene.id, scene]));
}

/** Live layer edits with the basis of what they changed NOW; an edit whose layer is not in `source` gets none. */
function recordLayerBases(scenes: ReadonlyMap<string, TimelineScene>, doc: LayerEditsDocument, sources: TimelineAssetSources) {
  const layers: Record<string, LayerEditBasis> = {};
  for (const scene of scenes.values()) {
    for (const layer of scene.layers) {
      const key = layerEditKey(scene.id, layer.id);
      if (doc.edits[key]) layers[key] = { scene: sceneBasis(scene, sources), layer: layerBasis(layer, sources) };
    }
  }
  return layers;
}

function recordSceneBases(scenes: ReadonlyMap<string, TimelineScene>, overrides: SceneTransitionOverrides, sources: TimelineAssetSources) {
  const out: Record<string, SceneBasis> = {};
  for (const sceneId of Object.keys(overrides)) {
    const scene = scenes.get(sceneId);
    if (scene) out[sceneId] = sceneBasis(scene, sources);
  }
  return out;
}

/** The recipe's edit maps while it is being composed (local, mutable, never escapes `composeVideoRecipe`). */
interface ComposingEdits {
  readonly edits: Record<string, LayerEdit>;
  readonly transitions: Record<string, SceneTransition>;
  readonly bases: { readonly layers: Record<string, LayerEditBasis>; readonly scenes: Record<string, SceneBasis> };
}

/** Stale edits go back under their ORIGINAL keys and bases — unless a live edit took that key (it supersedes them). */
function carryStale(stale: readonly StaleRecipeEdit[], live: ComposingEdits): void {
  for (const entry of stale) {
    if (entry.kind === 'layer' && !live.edits[entry.key]) {
      live.edits[entry.key] = entry.edit;
      if (entry.basis) live.bases.layers[entry.key] = entry.basis;
    } else if (entry.kind === 'transition' && !live.transitions[entry.sceneId]) {
      live.transitions[entry.sceneId] = entry.transition;
      if (entry.basis !== undefined) live.bases.scenes[entry.sceneId] = entry.basis;
    }
  }
}

/** The recipe to store: the editor's state over `source` (the UNEDITED timeline) and its asset map. */
export function composeVideoRecipe(source: VideoTimeline, sources: TimelineAssetSources, state: VideoRecipeState): VideoRecipe {
  const scenes = scenesById(source);
  const live: ComposingEdits = {
    edits: { ...state.layerEdits.edits },
    transitions: { ...state.transitions },
    bases: { layers: recordLayerBases(scenes, state.layerEdits, sources), scenes: recordSceneBases(scenes, state.transitions, sources) },
  };
  carryStale(state.stale, live);
  return {
    schemaVersion: VIDEO_RECIPE_SCHEMA_VERSION,
    layerEdits: { ...EMPTY_LAYER_EDITS, edits: live.edits },
    transitions: live.transitions,
    audio: state.audio,
    bases: live.bases,
    ...posterOf(state),
  };
}

/** The cover picked now; else a stale one, carried untouched (like stale edits) until the person removes it. */
function posterOf(state: VideoRecipeState): { readonly poster?: VideoRecipePoster } {
  if (state.poster) return { poster: state.poster };
  const stale = state.stale.find((entry) => entry.kind === 'poster');
  return stale?.kind === 'poster' ? { poster: stale.poster } : {};
}
