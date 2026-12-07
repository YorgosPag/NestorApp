/**
 * ADR-956 Δ42β · 2α — the site worker in the vocabulary: the FIRST client character. The client list is derived from
 * the root, so one entry makes it the whole list, while the owl stays out (Δ42α).
 */
import { SITE_WORKER_RIG } from '../mascot/characters/site-worker';
import { CLIENT_MASCOT_CHARACTERS, MASCOT_CHARACTERS, mascotCharacterOf } from '../mascot/mascot-characters';

describe('the site worker — the first client character (Δ42β)', () => {
  it('is a CLIENT character with its own rig', () => {
    expect(MASCOT_CHARACTERS['site-worker'].audience).toBe('client');
    expect(MASCOT_CHARACTERS['site-worker'].rig).toBe(SITE_WORKER_RIG);
    expect(mascotCharacterOf('site-worker')).toBe(MASCOT_CHARACTERS['site-worker']);
  });

  it('the client list is exactly the worker — the owl stays a platform character (Δ42α)', () => {
    expect(CLIENT_MASCOT_CHARACTERS).toEqual(['site-worker']);
  });
});
