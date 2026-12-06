/**
 * ADR-956 Δ42 — the closed vocabulary of mascot characters: every id has a rig on the shared skeleton and says whose it
 * is; the client list is derived from the root and NEVER contains a platform character (Δ42α: the owl stays Nestor's).
 */
import { NESTOR_OWL_RIG } from '../mascot/characters/nestor-owl';
import {
  CLIENT_MASCOT_CHARACTERS,
  isMascotCharacterId,
  MASCOT_CHARACTER_IDS,
  MASCOT_CHARACTERS,
  mascotCharacterOf,
} from '../mascot/mascot-characters';

describe('MASCOT_CHARACTERS — the root', () => {
  it('the ids list is the root, in declaration order', () => {
    expect(MASCOT_CHARACTER_IDS).toEqual(Object.keys(MASCOT_CHARACTERS));
  });

  it('every character says whose it is and has a rig with a non-empty view', () => {
    for (const id of MASCOT_CHARACTER_IDS) {
      const character = MASCOT_CHARACTERS[id];
      expect(['platform', 'client']).toContain(character.audience);
      expect(character.rig.view.w).toBeGreaterThan(0);
      expect(character.rig.view.h).toBeGreaterThan(0);
    }
  });

  it('the owl of Nestor is a PLATFORM character with its own rig (Δ42α)', () => {
    expect(MASCOT_CHARACTERS['nestor-owl'].audience).toBe('platform');
    expect(MASCOT_CHARACTERS['nestor-owl'].rig).toBe(NESTOR_OWL_RIG);
  });
});

describe('CLIENT_MASCOT_CHARACTERS — derived, never hand-listed', () => {
  it('is exactly the client-audience ids of the root, in order', () => {
    expect(CLIENT_MASCOT_CHARACTERS).toEqual(MASCOT_CHARACTER_IDS.filter((id) => MASCOT_CHARACTERS[id].audience === 'client'));
  });

  it('never offers a platform character to a client company', () => {
    for (const id of CLIENT_MASCOT_CHARACTERS) expect(MASCOT_CHARACTERS[id].audience).toBe('client');
    expect(CLIENT_MASCOT_CHARACTERS).not.toContain('nestor-owl');
  });
});

describe('lookup of stored data', () => {
  it('a vocabulary id resolves to its character', () => {
    expect(isMascotCharacterId('nestor-owl')).toBe(true);
    expect(mascotCharacterOf('nestor-owl')).toBe(MASCOT_CHARACTERS['nestor-owl']);
  });

  it('an unknown id — or an inherited property name — resolves to nothing', () => {
    for (const stray of ['robot', '', 'toString', '__proto__', 'constructor']) {
      expect(isMascotCharacterId(stray)).toBe(false);
      expect(mascotCharacterOf(stray)).toBeNull();
    }
  });
});
