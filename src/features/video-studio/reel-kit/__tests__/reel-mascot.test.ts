/**
 * ADR-956 Δ42β Β5 · 2α · ADR-957 §3.33 — η επιλογή παρουσιαστή του Reel: επιλογές παράγωγες του λεξιλογίου, διπλή πύλη,
 * κλειστός διακόπτης ⇒ κανένας παρουσιαστής.
 *
 * Ο εργάτης (`'site-worker'`) είναι ο πρώτος χαρακτήρας πελάτη ⇒ τα tests χρησιμοποιούν το ΑΛΗΘΙΝΟ λεξιλόγιο, χωρίς cast.
 * Μόνο η περίπτωση «κενή λίστα» φορτώνει το `reel-mascot` πάνω σε λεξιλόγιο με `CLIENT_MASCOT_CHARACTERS: []`
 * (`jest.doMock` σε απομονωμένο registry), γιατί καμία αληθινή κατάσταση δεν την παράγει πια.
 */

import { NEUTRAL_REEL_MASCOT_PALETTE } from '../mascot-palettes';
import {
  DEFAULT_LISTING_REEL_MASCOT,
  isReelMascotOffered,
  REEL_MASCOT_CHOICES,
  REEL_MASCOT_NONE,
  reelPresenterFor,
} from '../reel-mascot';

type ReelMascotModule = typeof import('../reel-mascot');
type CharactersModule = typeof import('@/lib/media/video-composer/mascot/mascot-characters');

const CHARACTERS = '@/lib/media/video-composer/mascot/mascot-characters';

/** Το `reel-mascot` φορτωμένο πάνω σε λεξιλόγιο ΧΩΡΙΣ χαρακτήρες πελατών. */
function loadWithoutClients(): ReelMascotModule {
  const holder: { module?: ReelMascotModule } = {};
  jest.isolateModules(() => {
    jest.doMock(CHARACTERS, () => ({ ...jest.requireActual<CharactersModule>(CHARACTERS), CLIENT_MASCOT_CHARACTERS: [] }));
    holder.module = jest.requireActual<ReelMascotModule>('../reel-mascot');
  });
  if (holder.module === undefined) throw new Error('reel-mascot not loaded');
  return holder.module;
}

describe('reel-mascot — επιλογές από το λεξιλόγιο', () => {
  it('«Καμία» πρώτη, μετά οι χαρακτήρες πελατών· η προεπιλογή είναι ΜΙΑ σταθερά = «Καμία»', () => {
    expect(REEL_MASCOT_CHOICES).toEqual([REEL_MASCOT_NONE, 'site-worker']);
    expect(DEFAULT_LISTING_REEL_MASCOT).toBe(REEL_MASCOT_NONE);
  });

  it('χωρίς χαρακτήρες πελατών ⇒ μόνο «Καμία», ακόμη κι αν το λεξιλόγιο έχει χαρακτήρα πλατφόρμας (Δ42α)', () => {
    const real = jest.requireActual<CharactersModule>(CHARACTERS);
    expect(real.MASCOT_CHARACTER_IDS.some((id) => real.MASCOT_CHARACTERS[id].audience === 'platform')).toBe(true);
    const m = loadWithoutClients();
    expect(m.REEL_MASCOT_CHOICES).toEqual([m.REEL_MASCOT_NONE]);
  });
});

describe('reel-mascot — διπλή πύλη', () => {
  it('ο επιλογέας φαίνεται μόνο με ανοιχτό διακόπτη ΚΑΙ μη κενή λίστα', () => {
    expect(isReelMascotOffered(true)).toBe(true);
    expect(isReelMascotOffered(false)).toBe(false);
    expect(loadWithoutClients().isReelMascotOffered(true)).toBe(false);
  });

  it('κλειστός διακόπτης ⇒ κανένας παρουσιαστής, ό,τι κι αν επιλέχθηκε', () => {
    expect(reelPresenterFor('site-worker', false)).toBeNull();
    expect(reelPresenterFor(REEL_MASCOT_NONE, false)).toBeNull();
  });

  it('ανοιχτός διακόπτης: «Καμία» ⇒ null · χαρακτήρας ⇒ ο ίδιος, με την ουδέτερη παλέτα', () => {
    expect(reelPresenterFor(REEL_MASCOT_NONE, true)).toBeNull();
    expect(reelPresenterFor('site-worker', true)).toEqual({ character: 'site-worker', palette: NEUTRAL_REEL_MASCOT_PALETTE });
  });
});
