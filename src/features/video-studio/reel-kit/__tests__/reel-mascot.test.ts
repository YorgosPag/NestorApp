/**
 * ADR-956 Δ42β Β5 · ADR-957 §3.33 — η επιλογή παρουσιαστή του Reel: επιλογές παράγωγες του λεξιλογίου, διπλή πύλη,
 * κλειστός διακόπτης ⇒ κανένας παρουσιαστής.
 *
 * Η λίστα χαρακτήρων πελατών είναι σήμερα ΚΕΝΗ (ο εργάτης έρχεται με το 2α) ⇒ το λεξιλόγιο φορτώνεται εδώ με
 * test-only χαρακτήρα πελάτη (`jest.doMock` σε απομονωμένο registry), χωρίς να αλλάξει ο παραγωγικός τύπος.
 */

import type { ClientMascotCharacterId } from '@/lib/media/video-composer';
import { NEUTRAL_REEL_MASCOT_PALETTE } from '../mascot-palettes';

type ReelMascotModule = typeof import('../reel-mascot');
type CharactersModule = typeof import('@/lib/media/video-composer/mascot/mascot-characters');

const CHARACTERS = '@/lib/media/video-composer/mascot/mascot-characters';

/**
 * Test-only χαρακτήρας πελάτη. Στενό cast, ΜΟΝΟ στον `ClientMascotCharacterId`: σήμερα ο τύπος είναι `never` (καμία
 * εγγραφή `audience: 'client'` στο λεξιλόγιο), άρα καμία τιμή δεν τον ικανοποιεί χωρίς cast.
 */
const TEST_CLIENT = 'test-client' as ClientMascotCharacterId;

/** Το `reel-mascot` φορτωμένο πάνω σε λεξιλόγιο με λίστα πελατών `clients`. */
function loadWithClients(clients: readonly ClientMascotCharacterId[]): ReelMascotModule {
  const holder: { module?: ReelMascotModule } = {};
  jest.isolateModules(() => {
    jest.doMock(CHARACTERS, () => ({ ...jest.requireActual<CharactersModule>(CHARACTERS), CLIENT_MASCOT_CHARACTERS: clients }));
    holder.module = jest.requireActual<ReelMascotModule>('../reel-mascot');
  });
  if (holder.module === undefined) throw new Error('reel-mascot not loaded');
  return holder.module;
}

describe('reel-mascot — επιλογές από το λεξιλόγιο', () => {
  it('«Καμία» πρώτη, μετά οι χαρακτήρες πελατών· η προεπιλογή είναι ΜΙΑ σταθερά = «Καμία»', () => {
    const m = loadWithClients([TEST_CLIENT]);
    expect(m.REEL_MASCOT_CHOICES).toEqual([m.REEL_MASCOT_NONE, TEST_CLIENT]);
    expect(m.DEFAULT_LISTING_REEL_MASCOT).toBe(m.REEL_MASCOT_NONE);
  });

  it('χωρίς χαρακτήρες πελατών ⇒ μόνο «Καμία», ακόμη κι αν το λεξιλόγιο έχει χαρακτήρα πλατφόρμας (Δ42α)', () => {
    const real = jest.requireActual<CharactersModule>(CHARACTERS);
    expect(real.MASCOT_CHARACTER_IDS.some((id) => real.MASCOT_CHARACTERS[id].audience === 'platform')).toBe(true);
    const m = loadWithClients([]);
    expect(m.REEL_MASCOT_CHOICES).toEqual([m.REEL_MASCOT_NONE]);
  });
});

describe('reel-mascot — διπλή πύλη', () => {
  it('ο επιλογέας φαίνεται μόνο με ανοιχτό διακόπτη ΚΑΙ μη κενή λίστα', () => {
    const withClient = loadWithClients([TEST_CLIENT]);
    const empty = loadWithClients([]);
    expect(withClient.isReelMascotOffered(true)).toBe(true);
    expect(withClient.isReelMascotOffered(false)).toBe(false);
    expect(empty.isReelMascotOffered(true)).toBe(false);
  });

  it('κλειστός διακόπτης ⇒ κανένας παρουσιαστής, ό,τι κι αν επιλέχθηκε', () => {
    const m = loadWithClients([TEST_CLIENT]);
    expect(m.reelPresenterFor(TEST_CLIENT, false)).toBeNull();
    expect(m.reelPresenterFor(m.REEL_MASCOT_NONE, false)).toBeNull();
  });

  it('ανοιχτός διακόπτης: «Καμία» ⇒ null · χαρακτήρας ⇒ ο ίδιος, με την ουδέτερη παλέτα', () => {
    const m = loadWithClients([TEST_CLIENT]);
    expect(m.reelPresenterFor(m.REEL_MASCOT_NONE, true)).toBeNull();
    expect(m.reelPresenterFor(TEST_CLIENT, true)).toEqual({ character: TEST_CLIENT, palette: NEUTRAL_REEL_MASCOT_PALETTE });
  });
});
