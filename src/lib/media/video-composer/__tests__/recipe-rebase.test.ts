/**
 * ADR-957 §3.31 (Κ5 Φ2) — the pure parts of the editor's recipe:
 *   · `rebaseRecipeEdits`: a rebuilt source re-binds the edits by their SOURCE (reordered ⇒ follows; gone ⇒ stale, kept);
 *   · `rebaseEditorHistory`: the SAME re-binding over every stored state of the undo history (Δ3), losing nothing;
 *   · `videoPreflight`: every stale edit is ONE `recipe-stale` warning, after all the others.
 */

import { emptyHistory, recordHistory } from '@/lib/history/edit-history';

import { layerEditsStep, transitionsStep } from '../editor-history';
import { EMPTY_LAYER_EDITS, layerEditKey } from '../layer-edits';
import { videoPreflight } from '../preflight/video-preflight';
import { EMPTY_RECIPE_EDITS, mergeStale, rebaseEditorHistory, rebaseRecipeEdits, type RecipeSource } from '../recipe/rebase-recipe';
import type { VideoEditorHistoryState } from '../editor-history';
import { galleryReel, PHOTO_A, PHOTO_B, sceneOf } from './recipe-fixtures';

const MOVED = { box: { x: 0.5, y: 0.5, w: 0.2, h: 0.1 } } as const;
const FADE = { kind: 'crossfade', durationSec: 0.8 } as const;

const asSource = (reel: ReturnType<typeof galleryReel>): RecipeSource => ({ timeline: reel.source, sources: reel.sources });

const AB = galleryReel([PHOTO_A, PHOTO_B]);
const BA = galleryReel([PHOTO_B, PHOTO_A]);
const ONLY_B = galleryReel([PHOTO_B]);
const badgeOn = (reel: ReturnType<typeof galleryReel>, url: string) => layerEditKey(sceneOf(reel, url), 'badge');

describe('rebaseRecipeEdits', () => {
  it('the same source ⇒ the SAME object (nothing downstream re-renders)', () => {
    const edits = { ...EMPTY_RECIPE_EDITS, transitions: { [sceneOf(AB, PHOTO_A)]: FADE } };
    expect(rebaseRecipeEdits(asSource(AB), asSource(AB), edits)).toBe(edits);
  });

  it('a reordered gallery ⇒ every edit FOLLOWS its photo', () => {
    const edits = {
      layerEdits: { ...EMPTY_LAYER_EDITS, edits: { [badgeOn(AB, PHOTO_A)]: MOVED } },
      transitions: { [sceneOf(AB, PHOTO_A)]: FADE },
      stale: [],
    };
    const rebased = rebaseRecipeEdits(asSource(AB), asSource(BA), edits);
    expect(rebased.layerEdits.edits).toEqual({ [badgeOn(BA, PHOTO_A)]: MOVED });
    expect(rebased.transitions).toEqual({ [sceneOf(BA, PHOTO_A)]: FADE });
    expect(rebased.stale).toEqual([]);
  });

  it('a photo that left ⇒ its edits stale (kept), and back again ⇒ applied again', () => {
    const edits = { ...EMPTY_RECIPE_EDITS, layerEdits: { ...EMPTY_LAYER_EDITS, edits: { [badgeOn(AB, PHOTO_A)]: MOVED } } };
    const gone = rebaseRecipeEdits(asSource(AB), asSource(ONLY_B), edits);
    expect(gone.layerEdits.edits).toEqual({});
    expect(gone.stale.map((entry) => entry.reason)).toEqual(['scene-missing']);
    const back = rebaseRecipeEdits(asSource(ONLY_B), asSource(BA), gone);
    expect(back.layerEdits.edits).toEqual({ [badgeOn(BA, PHOTO_A)]: MOVED });
    expect(back.stale).toEqual([]);
  });
});

describe('rebaseEditorHistory (Δ3)', () => {
  const onA = { ...EMPTY_LAYER_EDITS, edits: { [badgeOn(AB, PHOTO_A)]: MOVED } };
  const stepOnA = layerEditsStep(EMPTY_LAYER_EDITS, onA);
  const fadeA = transitionsStep({}, { [sceneOf(AB, PHOTO_A)]: FADE });
  const stack = [stepOnA, fadeA].reduce(
    (history, entry) => (entry ? recordHistory(history, entry) : history),
    emptyHistory<VideoEditorHistoryState>(),
  );

  it('every stored state is re-bound: an undo after a reorder lands on the same PHOTO', () => {
    const { history, stale } = rebaseEditorHistory(asSource(AB), asSource(BA), stack);
    expect(stale).toEqual([]);
    const [layers, cut] = history.past;
    expect(layers.after).toEqual({ kind: 'layer-edits', doc: { ...EMPTY_LAYER_EDITS, edits: { [badgeOn(BA, PHOTO_A)]: MOVED } } });
    expect(cut.after).toEqual({ kind: 'transitions', overrides: { [sceneOf(BA, PHOTO_A)]: FADE } });
  });

  it('what a snapshot can no longer place is reported ONCE (never left under a key that names another layer)', () => {
    const { history, stale } = rebaseEditorHistory(asSource(AB), asSource(ONLY_B), stack);
    expect(history.past[0].after).toEqual({ kind: 'layer-edits', doc: EMPTY_LAYER_EDITS });
    expect(stale.map((entry) => entry.kind)).toEqual(['layer', 'transition']);
  });

  it('mergeStale keeps the first of the same edit (kind + original key)', () => {
    const { stale } = rebaseEditorHistory(asSource(AB), asSource(ONLY_B), stack);
    expect(mergeStale(stale, stale)).toBe(stale);
  });
});

describe('videoPreflight — recipe-stale (§3.31)', () => {
  it('one warning per stale edit, after every other group; none without stale edits', () => {
    const { stale } = rebaseEditorHistory(asSource(AB), asSource(ONLY_B), recordHistory(
      emptyHistory<VideoEditorHistoryState>(),
      { before: { kind: 'transitions', overrides: {} }, after: { kind: 'transitions', overrides: { [sceneOf(AB, PHOTO_A)]: FADE } } },
    ));
    const issues = videoPreflight({ timeline: ONLY_B.source, platforms: [], stale });
    expect(issues.at(-1)).toEqual({ kind: 'recipe-stale', stale: stale[0] });
    expect(issues.filter((issue) => issue.kind === 'recipe-stale')).toHaveLength(1);
    expect(videoPreflight({ timeline: ONLY_B.source, platforms: [] }).some((issue) => issue.kind === 'recipe-stale')).toBe(false);
  });
});
