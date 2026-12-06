/**
 * ADR-957 §3.31 (Κ5 Φ2) — the editor driven by its host's recipe. The anchors:
 *   1. seeding with a recipe gives the SAME timeline as the pure `applyVideoRecipe` (no second applier can drift);
 *   2. ONE `onChange` per step — none on mount, none per previewed move of a gesture;
 *   3. what is reported reopens to the same timeline (round trip);
 *   4. a rebuilt source with the gallery reordered keeps every edit on its PHOTO — and so does an undo after it (Δ3);
 *   5. an edit whose photo left is stale: kept in every report, discarded only by the person, undoably (Δ2);
 *   6. the cover picked by hand is part of the recipe, with the scene it shows;
 *   7. without a recipe the editor behaves as before Κ5 (nothing reported, no re-binding);
 *   8. the cover picked by hand KEEPS ITS FRAME: an edit does not move it, a reordered gallery moves it WITH its photo,
 *      a photo that left releases it on screen and keeps it stale in the recipe.
 */
import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';

import { MUSIC_ASSETS } from '@/config/music-assets';
import {
  anchorPoster,
  applyVideoRecipe,
  composeVideoRecipe,
  EMPTY_LAYER_EDITS,
  layerEditKey,
  timelineGeometry,
  withTimelineAudio,
  type TimelineTextMeasure,
  type VideoRecipe,
} from '@/lib/media/video-composer';
import {
  BADGE_ASSET,
  galleryReel,
  PHOTO_A,
  PHOTO_B,
  sceneOf,
  type GalleryReel,
} from '@/lib/media/video-composer/__tests__/recipe-fixtures';

import { useAudioEdits } from '../use-audio-edits';
import { useEditorHistory } from '../use-editor-history';
import { useEditorRecipe, useRecipeEdits, type EditorRecipeOptions } from '../use-editor-recipe';

/** Like `use-audio-edits.test`: a track added at 2 s fills the lane to its end ⇒ the room to drag is to the LEFT. */
const PLAYHEAD = { current: () => 2 };
const MUSIC = MUSIC_ASSETS[0]?.id ?? '';
const measure: TimelineTextMeasure = (text, fontPx) => text.length * fontPx * 0.5;
const MOVED = { box: { x: 0.5, y: 0.5, w: 0.2, h: 0.1 } } as const;
const FADE = { kind: 'crossfade', durationSec: 0.8 } as const;

interface Props {
  readonly reel: GalleryReel;
  readonly options: EditorRecipeOptions | undefined;
}

/** The editor's recipe-bearing state, wired in the workspace's order: edits → transitions → audio → recipe. */
function useEditorUnderTest({ reel, options }: Props) {
  const history = useEditorHistory();
  const edits = useRecipeEdits(reel.source, options, history);
  const audio = useAudioEdits(edits.transitions.timeline, PLAYHEAD, history, edits.seed.audio);
  // The cover's contract (`usePosterFrame`) without its canvas: a pick is the frame, a release is none.
  const [pickedFrame, setPosterFrame] = useState(edits.seed.posterFrame);
  const poster = { pickedFrame, choose: async (frame: number) => setPosterFrame(frame), release: () => setPosterFrame(null) };
  useEditorRecipe({ source: reel.source, options, edits: edits.handle, audio: audio.settled, poster, history });
  const timeline = withTimelineAudio(edits.transitions.timeline, audio.settled);
  return { history, edits, audio, timeline, setPosterFrame, pickedFrame };
}

/** The person moved the badge on photo A and faded into it, in the gallery [A, B]. */
function recipeOnA(): VideoRecipe {
  const reel = galleryReel([PHOTO_A, PHOTO_B]);
  const onA = sceneOf(reel, PHOTO_A);
  return composeVideoRecipe(reel.source, reel.sources, {
    layerEdits: { ...EMPTY_LAYER_EDITS, edits: { [layerEditKey(onA, 'badge')]: MOVED } },
    transitions: { [onA]: FADE },
    audio: {},
    stale: [],
  });
}

function mount(reel: GalleryReel, initial: VideoRecipe | null) {
  const onChange = jest.fn<void, [VideoRecipe]>();
  const options = (r: GalleryReel): EditorRecipeOptions => ({ initial, sources: r.sources, onChange });
  const hook = renderHook((props: Props) => useEditorUnderTest(props), { initialProps: { reel, options: options(reel) } });
  const rebuild = (next: GalleryReel) => hook.rerender({ reel: next, options: options(next) });
  const last = (): VideoRecipe | undefined => onChange.mock.calls.at(-1)?.[0];
  return { ...hook, onChange, rebuild, last };
}

describe('useEditorRecipe — the editor as a persistent document (ADR-957 §3.31 Φ2)', () => {
  it('a registered track exists to build the audio steps with', () => {
    expect(MUSIC).not.toBe('');
  });

  it('1 · seeded with a recipe ⇒ the SAME timeline as applyVideoRecipe, and nothing reported on mount', () => {
    const reel = galleryReel([PHOTO_A, PHOTO_B]);
    const recipe = recipeOnA();
    const { result, onChange } = mount(reel, recipe);
    expect(result.current.timeline).toEqual(applyVideoRecipe(reel.source, reel.sources, recipe, measure).timeline);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('2 · ONE report per step: a box move · a track · a dragged clip (many previews, one release) · an undo', () => {
    const reel = galleryReel([PHOTO_A, PHOTO_B]);
    const { result, onChange } = mount(reel, null);
    act(() => result.current.edits.layerEdits.edit(layerEditKey(sceneOf(reel, PHOTO_B), 'badge'), MOVED));
    expect(onChange).toHaveBeenCalledTimes(1);
    act(() => { result.current.audio.onAddMusic(MUSIC); });
    expect(onChange).toHaveBeenCalledTimes(2);
    const id = result.current.audio.audio.musicClips?.[0]?.id ?? '';
    const before = result.current.audio.audio;
    act(() => {
      for (const startSec of [1.5, 1, 0.5, 0]) {
        result.current.audio.onPreview({ kind: 'place-music', id, edit: { startSec, endSec: startSec + 4, edge: 'move' } });
      }
    });
    expect(result.current.audio.audio).not.toBe(before);
    expect(onChange).toHaveBeenCalledTimes(2);
    act(() => result.current.audio.onCommit());
    expect(onChange).toHaveBeenCalledTimes(3);
    act(() => result.current.history.undo());
    expect(onChange).toHaveBeenCalledTimes(4);
  });

  it('3 · what is reported reopens to the same timeline', () => {
    const reel = galleryReel([PHOTO_A, PHOTO_B]);
    const first = mount(reel, recipeOnA());
    act(() => first.result.current.edits.transitions.setTransition(sceneOf(reel, PHOTO_B), FADE));
    const saved = first.last();
    expect(saved).toBeDefined();
    const reopened = mount(reel, saved ?? null);
    expect(reopened.result.current.timeline).toEqual(first.result.current.timeline);
  });

  it('4 · the gallery reordered while open ⇒ the edit follows its PHOTO, and an undo after it too (Δ3)', () => {
    const reel = galleryReel([PHOTO_A, PHOTO_B]);
    const { result, rebuild } = mount(reel, recipeOnA());
    act(() => result.current.edits.layerEdits.edit(layerEditKey(sceneOf(reel, PHOTO_B), 'badge'), MOVED));
    const reordered = galleryReel([PHOTO_B, PHOTO_A]);
    act(() => rebuild(reordered));
    const doc = () => result.current.edits.layerEdits.state.doc.edits;
    expect(Object.keys(doc()).sort()).toEqual(
      [layerEditKey(sceneOf(reordered, PHOTO_A), 'badge'), layerEditKey(sceneOf(reordered, PHOTO_B), 'badge')].sort(),
    );
    act(() => result.current.history.undo());
    expect(Object.keys(doc())).toEqual([layerEditKey(sceneOf(reordered, PHOTO_A), 'badge')]);
    expect(result.current.edits.transitions.overrides).toEqual({ [sceneOf(reordered, PHOTO_A)]: FADE });
  });

  it('5 · the photo left ⇒ stale, kept in every report, discarded only by the person — undoably (Δ2)', () => {
    const { result, rebuild, last, onChange } = mount(galleryReel([PHOTO_A, PHOTO_B]), recipeOnA());
    act(() => rebuild(galleryReel([PHOTO_B])));
    const stale = () => result.current.edits.stale.stale;
    expect(stale().map((entry) => entry.reason)).toEqual(['scene-missing', 'scene-missing']);
    expect(result.current.edits.layerEdits.state.doc.edits).toEqual({});
    // Kept under their original keys and bases ⇒ the recipe is unchanged ⇒ nothing to report (nothing to lose either).
    expect(onChange).not.toHaveBeenCalled();
    const [layerEntry] = stale();
    act(() => result.current.edits.stale.discard(layerEntry));
    expect(stale()).toHaveLength(1);
    expect(Object.keys(last()?.layerEdits.edits ?? {})).toHaveLength(0);
    expect(Object.keys(last()?.transitions ?? {})).toHaveLength(1);
    act(() => result.current.history.undo());
    expect(stale()).toHaveLength(2);
    expect(Object.keys(last()?.layerEdits.edits ?? {})).toHaveLength(1);
  });

  it('6 · the cover picked by hand is in the recipe, with the scene it shows (one report)', () => {
    const reel = galleryReel([PHOTO_A]);
    const { result, onChange, last } = mount(reel, null);
    act(() => result.current.setPosterFrame(12));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(last()?.poster).toEqual(anchorPoster(reel.source, reel.sources, 12));
  });

  it('8 · the cover keeps its frame: an edit leaves it, a reorder moves it with its photo, a photo that left releases it', () => {
    const reel = galleryReel([PHOTO_A, PHOTO_B]);
    const { result, rebuild, last } = mount(reel, null);
    const { fps } = timelineGeometry(reel.source);
    const frameOnA = 2 * fps + 10; // intro 2 s, then 10 frames into photo A
    const photoFrames = 3 * fps; // each photo scene lasts 3 s
    act(() => result.current.setPosterFrame(frameOnA));
    act(() => result.current.edits.layerEdits.edit(layerEditKey(sceneOf(reel, PHOTO_A), 'badge'), MOVED));
    expect(result.current.pickedFrame).toBe(frameOnA);
    expect(last()?.poster?.frame).toBe(frameOnA);
    const reordered = galleryReel([PHOTO_B, PHOTO_A]);
    act(() => rebuild(reordered));
    expect(result.current.pickedFrame).toBe(frameOnA + photoFrames); // photo A now after photo B (3 s)
    expect(last()?.poster).toEqual(anchorPoster(reordered.source, reordered.sources, frameOnA + photoFrames));
    act(() => rebuild(galleryReel([PHOTO_B])));
    expect(result.current.pickedFrame).toBeNull();
    expect(result.current.edits.stale.stale.map((entry) => entry.kind)).toContain('poster');
    expect(last()?.poster?.scene).toBe(anchorPoster(reordered.source, reordered.sources, frameOnA + photoFrames).scene);
  });

  it('7 · without a recipe: nothing reported, and a rebuilt source is NOT re-bound (as before Κ5)', () => {
    const reel = galleryReel([PHOTO_A, PHOTO_B]);
    const hook = renderHook((props: Props) => useEditorUnderTest(props), { initialProps: { reel, options: undefined } });
    const key = layerEditKey(sceneOf(reel, PHOTO_A), 'badge');
    act(() => hook.result.current.edits.layerEdits.edit(key, MOVED));
    act(() => hook.rerender({ reel: galleryReel([PHOTO_B, PHOTO_A]), options: undefined }));
    expect(Object.keys(hook.result.current.edits.layerEdits.state.doc.edits)).toEqual([key]);
    expect(hook.result.current.edits.stale.stale).toEqual([]);
  });

  it('9 · a rebuilt source ⇒ the next edit is judged against the source the edits are BOUND to (Δ3 · §3.30)', () => {
    const BOX_A = { x: 0.1, y: 0.1, w: 0.2, h: 0.1 };
    const BOX_B = { x: 0.5, y: 0.5, w: 0.2, h: 0.1 };
    const boxOf = (url: string | undefined) => (url === PHOTO_B ? BOX_B : BOX_A);
    const reelOf = (photos: readonly string[]) =>
      galleryReel(photos, (i) => [{ id: 'badge', kind: 'image', assetId: BADGE_ASSET, fit: 'contain', box: boxOf(photos[i]) }]);
    const before = reelOf([PHOTO_A, PHOTO_B]);
    const key = layerEditKey('photo-1', 'badge');
    // denominator: photo-1 shows A ⇒ BOX_B is a visible move ⇒ ONE step
    const first = mount(before, null);
    act(() => first.result.current.edits.layerEdits.edit(key, { box: BOX_B }));
    expect(first.result.current.history.history.past).toHaveLength(1);
    // the gallery reordered: photo-1 now shows B, whose badge IS at BOX_B ⇒ nothing changes on screen ⇒ no step
    const { result, rebuild } = mount(before, null);
    act(() => rebuild(reelOf([PHOTO_B, PHOTO_A])));
    const steps = result.current.history.history.past.length;
    act(() => result.current.edits.layerEdits.edit(key, { box: BOX_B }));
    expect(result.current.history.history.past).toHaveLength(steps);
  });
});
