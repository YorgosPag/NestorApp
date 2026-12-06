/**
 * ADR-957 Κ5 — the recipe follows its SOURCE, never a position: a reordered gallery keeps every edit on its photo, a
 * missing or changed source is reported and KEPT (never applied elsewhere, never deleted), and a stored recipe applied
 * through the ONE order of the editor gives the editor's own timeline.
 */

import { withTimelineAudio } from '../audio/audio-edit';
import type { TimelineTextMeasure } from '../canvas-text-measure';
import { layerEditKey, withLayerEdits, EMPTY_LAYER_EDITS } from '../layer-edits';
import type { TimelineAssetSources } from '../load-timeline-assets';
import {
  applyVideoRecipe,
  bindRecipeEdits,
  composeVideoRecipe,
  readVideoRecipe,
  type VideoRecipe,
  type VideoRecipeState,
} from '../recipe';
import { withSceneTransitions } from '../scene-transition-settings';
import type { SceneTransition, TimelineScene, TimelineTextLayer, VideoTimeline } from '../timeline-types';
import { chapter, scene, timeline } from './timeline-fixtures';

const measure: TimelineTextMeasure = (text, fontPx) => text.length * fontPx * 0.5;

function caption(text: string): TimelineTextLayer {
  return {
    id: 'caption-0', kind: 'text', text, fontSize: 0.02, fontWeight: 700, color: '#fff',
    align: 'start', verticalAlign: 'top', box: { x: 0.1, y: 0.7, w: 0.8, h: 0.1 },
  };
}

/** A photo scene the way the builders write it: positional id + asset id, the photo's caption on top. */
function photo(id: string, captionText: string): TimelineScene {
  return { id, durationSec: 3, background: { kind: 'image', assetId: id, fit: 'cover' }, layers: [caption(captionText)] };
}

/** The gallery as (url, caption) pairs, in order ⇒ the timeline AND its asset map, positional like the builders. */
function reel(gallery: readonly (readonly [string, string])[]): { source: VideoTimeline; sources: TimelineAssetSources } {
  const scenes = gallery.map(([, text], i) => photo(`photo-${i + 1}`, text));
  const sources = Object.fromEntries(gallery.map(([url], i) => [`photo-${i + 1}`, url]));
  return { source: timeline([chapter('c', [scene('intro', 2), ...scenes, scene('closing', 2)])]), sources };
}

const RED = { color: '#ff0000' } as const;
const FADE: SceneTransition = { kind: 'crossfade', durationSec: 0.8 };
const A = ['https://cdn/a.jpg', 'Living room'] as const;
const B = ['https://cdn/b.jpg', 'Kitchen'] as const;
const C = ['https://cdn/c.jpg', 'Garden'] as const;

/** The person edited the caption of photo A and the cut into it, in the gallery [A, B]. */
function recipeOnA(): VideoRecipe {
  const { source, sources } = reel([A, B]);
  const state: VideoRecipeState = {
    layerEdits: { ...EMPTY_LAYER_EDITS, edits: { [layerEditKey('photo-1', 'caption-0')]: RED } },
    transitions: { 'photo-1': FADE },
    audio: {},
    stale: [],
  };
  return composeVideoRecipe(source, sources, state);
}

const stored = (recipe: VideoRecipe): VideoRecipe => {
  const read = readVideoRecipe(JSON.parse(JSON.stringify(recipe)));
  if (read.status !== 'ok') throw new Error(`expected ok, got ${read.status}`);
  return read.recipe;
};

describe('recipe binding — the edit follows its source', () => {
  it('same gallery ⇒ every edit stays where it was', () => {
    const { source, sources } = reel([A, B]);
    const binding = bindRecipeEdits(source, sources, stored(recipeOnA()));
    expect(binding.layerEdits.edits).toEqual({ 'photo-1/caption-0': RED });
    expect(binding.transitions).toEqual({ 'photo-1': FADE });
    expect(binding.stale).toEqual([]);
  });

  it('reordered gallery [B, A] ⇒ the caption edit and the transition FOLLOW photo A to photo-2', () => {
    const { source, sources } = reel([B, A]);
    const binding = bindRecipeEdits(source, sources, stored(recipeOnA()));
    expect(binding.layerEdits.edits).toEqual({ 'photo-2/caption-0': RED });
    expect(binding.transitions).toEqual({ 'photo-2': FADE });
    expect(binding.stale).toEqual([]);
    expect(binding.bases.layers['photo-2/caption-0']).toEqual({ scene: `img:${A[0]}`, layer: `txt:${A[1]}` });
  });

  it('photo A removed ⇒ STALE (scene-missing): applied nowhere, never on the photo now at its position', () => {
    const { source, sources } = reel([C, B]);
    const binding = bindRecipeEdits(source, sources, stored(recipeOnA()));
    expect(binding.layerEdits.edits).toEqual({});
    expect(binding.transitions).toEqual({});
    expect(binding.stale.map((s) => [s.kind, s.reason])).toEqual([['layer', 'scene-missing'], ['transition', 'scene-missing']]);
  });

  it('a stale edit is KEPT by the next save and applies again when its photo comes back', () => {
    const removed = reel([C, B]);
    const binding = bindRecipeEdits(removed.source, removed.sources, stored(recipeOnA()));
    const saved = composeVideoRecipe(removed.source, removed.sources, {
      layerEdits: binding.layerEdits, transitions: binding.transitions, audio: {}, stale: binding.stale,
    });
    const back = reel([A, B]);
    const again = bindRecipeEdits(back.source, back.sources, stored(saved));
    expect(again.layerEdits.edits).toEqual({ 'photo-1/caption-0': RED });
    expect(again.transitions).toEqual({ 'photo-1': FADE });
  });

  it('same photo, caption text changed ⇒ the layer edit is STALE (source-changed); the transition still applies', () => {
    const { source, sources } = reel([[A[0], 'Salon'], B]);
    const binding = bindRecipeEdits(source, sources, stored(recipeOnA()));
    expect(binding.layerEdits.edits).toEqual({});
    expect(binding.stale.map((s) => s.reason)).toEqual(['source-changed']);
    expect(binding.transitions).toEqual({ 'photo-1': FADE });
  });

  it('photo A twice, neither at the stored position ⇒ STALE (scene-ambiguous), no guess', () => {
    const { source, sources } = reel([B, A, A]);
    const binding = bindRecipeEdits(source, sources, stored(recipeOnA()));
    expect(binding.layerEdits.edits).toEqual({});
    expect(binding.stale.map((s) => s.reason)).toEqual(['scene-ambiguous', 'scene-ambiguous']);
  });

  it('two edits reaching the same layer ⇒ the first (sorted key) keeps it, the other is STALE (conflict)', () => {
    const { source, sources } = reel([B, A]);
    const basis = { scene: `img:${A[0]}`, layer: `txt:${A[1]}` };
    const recipe = stored({
      ...recipeOnA(),
      layerEdits: { ...EMPTY_LAYER_EDITS, edits: { 'photo-1/caption-0': RED, 'photo-3/caption-0': { color: '#00ff00' } } },
      transitions: {},
      bases: { layers: { 'photo-1/caption-0': basis, 'photo-3/caption-0': basis }, scenes: {} },
    });
    const binding = bindRecipeEdits(source, sources, recipe);
    expect(binding.layerEdits.edits).toEqual({ 'photo-2/caption-0': RED });
    expect(binding.stale.map((s) => [s.kind === 'layer' ? s.key : s.sceneId, s.reason])).toEqual([['photo-3/caption-0', 'conflict']]);
  });

  it('an edit without a basis is never applied by position (no-basis)', () => {
    const { source, sources } = reel([A, B]);
    const binding = bindRecipeEdits(source, sources, stored({ ...recipeOnA(), bases: { layers: {}, scenes: {} } }));
    expect(binding.layerEdits.edits).toEqual({});
    expect(binding.stale.map((s) => s.reason)).toEqual(['no-basis', 'no-basis']);
  });
});

describe('recipe — stored, read back, applied', () => {
  it('JSON round trip + apply ⇒ exactly the editor order: layer edits → transitions → audio', () => {
    const { source, sources } = reel([A, B]);
    const audio = { musicClips: [{ id: 'm1', assetId: 'track', startSec: 0 }], ducking: 'gentle' as const };
    const recipe = stored({ ...recipeOnA(), audio, poster: { frame: 42 } });
    const applied = applyVideoRecipe(source, sources, recipe, measure);
    const editor = withTimelineAudio(
      withSceneTransitions(withLayerEdits(source, recipe.layerEdits, measure), recipe.transitions),
      audio,
    );
    expect(applied.timeline).toEqual(editor);
    expect(recipe.poster).toEqual({ frame: 42 });
  });

  it('an empty recipe leaves the source untouched (the SAME object)', () => {
    const { source, sources } = reel([A, B]);
    const read = readVideoRecipe(undefined);
    if (read.status !== 'ok') throw new Error(read.status);
    expect(applyVideoRecipe(source, sources, read.recipe, measure).timeline).toBe(source);
  });
});
