/**
 * ADR-957 §3.31 — the cover picked by hand KEEPS ITS FRAME: stored with the scene it shows, it follows that photo
 * across a rebuilt source; gone or shown twice ⇒ stale (kept, reported, placed again when the photo returns); a cover
 * without an anchor is never placed by position.
 */

import { bindRecipeEdits } from '../recipe/bind-recipe';
import { anchorPoster } from '../recipe/bind-poster';
import { EMPTY_RECIPE_EDITS, rebaseRecipe, type RecipeSource } from '../recipe/rebase-recipe';
import { composeVideoRecipe, EMPTY_VIDEO_RECIPE, readVideoRecipe } from '../recipe/video-recipe';
import { EMPTY_TIMELINE_AUDIO } from '../audio/audio-edit';
import { timelineGeometry, timelineSceneSpans } from '../timeline-timing';
import { galleryReel, PHOTO_A, PHOTO_B, sceneOf, type GalleryReel } from './recipe-fixtures';

const asSource = (reel: GalleryReel): RecipeSource => ({ timeline: reel.source, sources: reel.sources });

const AB = galleryReel([PHOTO_A, PHOTO_B]);
const BA = galleryReel([PHOTO_B, PHOTO_A]);
const ONLY_B = galleryReel([PHOTO_B]);
const AA = galleryReel([PHOTO_A, PHOTO_A]);
const ABA = galleryReel([PHOTO_A, PHOTO_B, PHOTO_A]);

/** A frame `offset` frames into the scene that shows `url`. */
function frameIn(reel: GalleryReel, url: string, offset: number): number {
  const span = timelineSceneSpans(reel.source).find((candidate) => candidate.scene.id === sceneOf(reel, url));
  if (!span) throw new Error('no span');
  return Math.round(span.startSec * timelineGeometry(reel.source).fps) + offset;
}

describe('the cover keeps its frame (§3.31)', () => {
  it('the same source ⇒ the same frame, and the anchor names the photo', () => {
    const frame = frameIn(AB, PHOTO_A, 10);
    const poster = anchorPoster(AB.source, AB.sources, frame);
    expect(poster).toMatchObject({ frame, sceneId: sceneOf(AB, PHOTO_A), offsetFrames: 10 });
    expect(bindRecipeEdits(AB.source, AB.sources, { ...EMPTY_VIDEO_RECIPE, poster })).toMatchObject({ posterFrame: frame, stale: [] });
  });

  it('a reordered gallery ⇒ the cover FOLLOWS its photo (same place inside it)', () => {
    const rebased = rebaseRecipe(asSource(AB), asSource(BA), EMPTY_RECIPE_EDITS, frameIn(AB, PHOTO_A, 10));
    expect(rebased.posterFrame).toBe(frameIn(BA, PHOTO_A, 10));
    expect(rebased.edits.stale).toEqual([]);
  });

  it('its photo left ⇒ stale (kept, not placed), and back again ⇒ placed again', () => {
    const gone = rebaseRecipe(asSource(AB), asSource(ONLY_B), EMPTY_RECIPE_EDITS, frameIn(AB, PHOTO_A, 10));
    expect(gone.posterFrame).toBeNull();
    expect(gone.edits.stale).toMatchObject([{ kind: 'poster', reason: 'scene-missing' }]);
    const back = rebaseRecipe(asSource(ONLY_B), asSource(BA), gone.edits, gone.posterFrame);
    expect(back.posterFrame).toBe(frameIn(BA, PHOTO_A, 10));
    expect(back.edits.stale).toEqual([]);
  });

  it('its photo shown twice ⇒ stale (`scene-ambiguous`), never a guess', () => {
    const twice = rebaseRecipe(asSource(AB), asSource(AA), EMPTY_RECIPE_EDITS, frameIn(AB, PHOTO_A, 10));
    // In place: photo-1 still shows A ⇒ it stays; the ambiguity bites only when the stored scene changed.
    expect(twice.posterFrame).toBe(frameIn(AB, PHOTO_A, 10));
    // From BA (A at photo-2) to ABA: photo-2 now shows B and A is in TWO scenes ⇒ no honest choice.
    const moved = rebaseRecipe(asSource(BA), asSource(ABA), EMPTY_RECIPE_EDITS, frameIn(BA, PHOTO_A, 10));
    expect(moved.posterFrame).toBeNull();
    expect(moved.edits.stale).toMatchObject([{ kind: 'poster', reason: 'scene-ambiguous' }]);
  });

  it('a stored cover without an anchor ⇒ `no-basis`: never placed by position', () => {
    const binding = bindRecipeEdits(AB.source, AB.sources, { ...EMPTY_VIDEO_RECIPE, poster: { frame: 12 } });
    expect(binding.posterFrame).toBeNull();
    expect(binding.stale).toMatchObject([{ kind: 'poster', reason: 'no-basis' }]);
  });

  it('a stale cover is carried in the saved recipe and read back with its anchor', () => {
    const gone = rebaseRecipe(asSource(AB), asSource(ONLY_B), EMPTY_RECIPE_EDITS, frameIn(AB, PHOTO_A, 10));
    const saved = composeVideoRecipe(ONLY_B.source, ONLY_B.sources, { ...gone.edits, audio: EMPTY_TIMELINE_AUDIO });
    const read = readVideoRecipe(JSON.parse(JSON.stringify(saved)));
    expect(read.status === 'ok' && read.recipe.poster).toEqual(anchorPoster(AB.source, AB.sources, frameIn(AB, PHOTO_A, 10)));
  });
});
