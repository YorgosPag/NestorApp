/**
 * ADR-956 Δ59 — Τ4: τα edits της συνεδρίας ακολουθούν τη φωτογραφία τους όταν ο άνθρωπος αλλάζει επιλογή/σειρά, με τα
 * ΑΛΗΘΙΝΑ χρονολόγια του Reel αγγελίας και την ΙΔΙΑ πράξη του επεξεργαστή (`rebaseRecipe`, ADR-957 Δ3).
 *
 * 🔑 Ό,τι δεν βρίσκει τη βάση του γίνεται stale (κρατιέται, αναφέρεται)· ποτέ θεσιακή μετατόπιση σε άλλη φωτογραφία ή άλλο
 *    κείμενο. Ισχύει και για αλλαγή σχήματος/γλώσσας (εγκεκριμένη συνέπεια, συντονιστής 2026-12-06).
 */

import {
  EMPTY_LAYER_EDITS,
  EMPTY_RECIPE_EDITS,
  layerEditKey,
  rebaseRecipe,
  type RecipeEdits,
  type RecipeSource,
  type SceneTransition,
  type TimelineScene,
} from '@/lib/media/video-composer';
import { publicListingFixture } from '@/test-utils/public-listing-fixture';
import type { ListingImage } from '@/types/public-listing';

import type { ListingReelPhotoSelection } from '../listing-video-readiness';
import { buildListingVideoTimeline, type ListingVideoTimelineInput } from '../listing-video-timeline';

const FADE: SceneTransition = { kind: 'crossfade', durationSec: 0.8 };
const measure: ListingVideoTimelineInput['measure'] = (text, fontPx) => text.length * fontPx * 0.55;
const image = (n: number): ListingImage =>
  ({ url: `https://cdn.example/photo_${n}.jpg`, width: 1600, height: 1200 }) as unknown as ListingImage;
const url = (n: number) => image(n).url;

const LISTING = publicListingFixture('lst_1', {
  title: 'Διαμέρισμα στο Παγκράτι',
  coverImage: image(0),
  gallery: [image(0), image(1), image(2), image(3)],
  areaSqm: 85,
});

function source(overrides: Partial<ListingVideoTimelineInput> = {}): RecipeSource {
  const result = buildListingVideoTimeline({
    listing: LISTING, custody: 'company', publicPageUrl: null, language: 'el', measure,
    texts: { price: '250.000 €', facts: ['85 m²'] },
    closing: { kind: 'agency', logoUrl: null, card: { name: 'ΑΛΦΑ', phone: '210', website: null } },
    ...overrides,
  });
  if (result.kind !== 'built') throw new Error(`αναμενόταν built, ήρθε ${result.kind}`);
  return { timeline: result.timeline, sources: result.sources };
}

const withSelection = (photoSelection: ListingReelPhotoSelection) => source({ photoSelection });

/** Η σκηνή που δείχνει τη φωτογραφία `n` (ως φόντο). */
function sceneShowing(src: RecipeSource, n: number): string {
  const scene = src.timeline.chapters[0].scenes.find((candidate: TimelineScene) =>
    candidate.background.kind === 'image' && src.sources[candidate.background.assetId] === url(n));
  if (!scene) throw new Error(`καμία σκηνή δεν δείχνει τη φωτογραφία ${n}`);
  return scene.id;
}

const transitionOn = (sceneId: string): RecipeEdits => ({ ...EMPTY_RECIPE_EDITS, transitions: { [sceneId]: FADE } });
const layerEdit = (key: string, color: string): RecipeEdits => ({
  ...EMPTY_RECIPE_EDITS,
  layerEdits: { ...EMPTY_LAYER_EDITS, edits: { [key]: { color } } },
});

describe('Reel αγγελίας — τα edits ακολουθούν τη φωτογραφία τους (ADR-956 Δ59 · ADR-957 Δ3 · Τ4)', () => {
  const before = source();

  it('αναδιάταξη: η μετάβαση της φωτογραφίας 3 την ακολουθεί στη νέα της θέση', () => {
    const after = withSelection({ order: [url(0), url(3)], excluded: [] });
    expect(sceneShowing(before, 3)).toBe('photo-3');
    expect(sceneShowing(after, 3)).toBe('photo-1');
    const { edits } = rebaseRecipe(before, after, transitionOn('photo-3'), null);
    expect(edits.transitions).toEqual({ 'photo-1': FADE });
    expect(edits.stale).toEqual([]);
  });

  it('εξαίρεση ⇒ η μετάβαση της φωτογραφίας γίνεται stale (κρατιέται)· επαναφορά ⇒ ξαναεφαρμόζεται στη φωτογραφία', () => {
    const without = withSelection({ order: [], excluded: [url(2)] });
    const out = rebaseRecipe(before, without, transitionOn('photo-2'), null).edits;
    expect(out.transitions).toEqual({});
    expect(out.stale).toEqual([expect.objectContaining({ kind: 'transition', sceneId: 'photo-2' })]);

    const back = rebaseRecipe(without, before, out, null).edits;
    expect(back.transitions).toEqual({ 'photo-2': FADE });
    expect(back.stale).toEqual([]);
  });

  it('αναδιάταξη ΧΩΡΙΣ αλλαγή εξωφύλλου ⇒ το edit του τίτλου στην εισαγωγή μένει', () => {
    const key = layerEditKey('intro', 'name');
    const after = withSelection({ order: [url(0), url(3), url(1)], excluded: [] });
    const { edits } = rebaseRecipe(before, after, layerEdit(key, '#ff0000'), null);
    expect(edits.layerEdits.edits).toEqual({ [key]: { color: '#ff0000' } });
  });

  // ADR-956 Δ59 (Β) · ADR-957 §3.34: η εισαγωγή είναι ΘΕΣΗ του προτύπου (Canva frame / CapCut replaceable clip), όχι η
  //    φωτογραφία της ⇒ νέο εξώφυλλο ⇒ τα edits τίτλου/τιμής μένουν.
  it('αλλαγή ΕΞΩΦΥΛΛΟΥ ⇒ το edit του τίτλου της εισαγωγής ΜΕΝΕΙ στην εισαγωγή', () => {
    const key = layerEditKey('intro', 'name');
    const after = withSelection({ order: [url(2)], excluded: [] });
    expect(sceneShowing(after, 2)).toBe('intro');
    const { edits } = rebaseRecipe(before, after, layerEdit(key, '#ff0000'), null);
    expect(edits.layerEdits.edits).toEqual({ [key]: { color: '#ff0000' } });
    expect(edits.stale).toEqual([]);
  });

  it('φωτογραφία που γίνεται ΕΞΩΦΥΛΛΟ ⇒ η μετάβασή της γίνεται stale, ΔΕΝ μπαίνει στην εισαγωγή', () => {
    const after = withSelection({ order: [url(2)], excluded: [] });
    const { edits } = rebaseRecipe(before, after, transitionOn('photo-2'), null);
    expect(edits.transitions).toEqual({});
    expect(edits.stale).toEqual([expect.objectContaining({ kind: 'transition', sceneId: 'photo-2' })]);
  });

  it('αλλαγή κειμένου (π.χ. γλώσσα) ⇒ το edit του κειμένου γίνεται stale, ΔΕΝ πέφτει στο νέο κείμενο', () => {
    const key = layerEditKey('intro', 'hook-0');
    const english = source({ texts: { price: '€250,000', facts: ['85 m²'] } });
    const { edits } = rebaseRecipe(before, english, layerEdit(key, '#ff0000'), null);
    expect(edits.layerEdits.edits).toEqual({});
    expect(edits.stale).toEqual([expect.objectContaining({ kind: 'layer', key })]);
  });

  it('αλλαγή σχήματος: το edit του τίτλου (ίδιο κείμενο) ακολουθεί', () => {
    const key = layerEditKey('intro', 'name');
    const { edits } = rebaseRecipe(before, source({ profile: 'long' }), layerEdit(key, '#ff0000'), null);
    expect(edits.layerEdits.edits).toEqual({ [key]: { color: '#ff0000' } });
  });
});
