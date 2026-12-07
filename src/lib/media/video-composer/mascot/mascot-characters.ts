/**
 * ADR-956 Δ42 (2026-12-06) — the CLOSED vocabulary of mascot characters: the ONE root every other declaration derives
 * from (the layer's `character` type, the client list, the painter's lookup).
 *
 * 🔑 Each character says WHOSE it is (`audience`): `'platform'` = Nestor's own videos only (Δ42α: the owl is never lent
 * to client companies) · `'client'` = offered to companies (Δ42β). The client list is DERIVED from the root, so a
 * platform character is kept out structurally — no screen has to remember to hide it.
 * 🔑 Adding a character = one entry here (its rig + audience). Pose and painter are shared (`mascot-pose` · the
 * painter), so a new character can never bring its own motion.
 *
 * @module lib/media/video-composer/mascot/mascot-characters
 */

import { NESTOR_OWL_RIG } from './characters/nestor-owl';
import { SITE_WORKER_RIG } from './characters/site-worker';
import type { MascotRig } from './mascot-rig';

/** Whose videos a character may appear in. */
export type MascotAudience = 'platform' | 'client';

export interface MascotCharacter {
  readonly audience: MascotAudience;
  readonly rig: MascotRig;
}

export const MASCOT_CHARACTERS = {
  'nestor-owl': { audience: 'platform', rig: NESTOR_OWL_RIG },
  'site-worker': { audience: 'client', rig: SITE_WORKER_RIG },
} as const satisfies Readonly<Record<string, MascotCharacter>>;

export type MascotCharacterId = keyof typeof MASCOT_CHARACTERS;

/** The ids whose `audience` is `'client'` — computed from the root, never listed by hand. */
export type ClientMascotCharacterId = {
  [K in MascotCharacterId]: (typeof MASCOT_CHARACTERS)[K]['audience'] extends 'client' ? K : never;
}[MascotCharacterId];

/** `true` ⇒ `id` names a character of the vocabulary (a stored timeline is data: it may carry anything). */
export function isMascotCharacterId(id: string): id is MascotCharacterId {
  return Object.prototype.hasOwnProperty.call(MASCOT_CHARACTERS, id);
}

/** The character behind `id`, or `null` for an id outside the vocabulary. */
export function mascotCharacterOf(id: string): MascotCharacter | null {
  return isMascotCharacterId(id) ? MASCOT_CHARACTERS[id] : null;
}

const isClientCharacter = (id: MascotCharacterId): id is ClientMascotCharacterId =>
  MASCOT_CHARACTERS[id].audience === 'client';

/** Every character id, in declaration order. */
export const MASCOT_CHARACTER_IDS: readonly MascotCharacterId[] = Object.keys(MASCOT_CHARACTERS).filter(isMascotCharacterId);

/** What a client company may choose from (Δ42β), in declaration order. Never contains a platform character (Δ42α). */
export const CLIENT_MASCOT_CHARACTERS: readonly ClientMascotCharacterId[] = MASCOT_CHARACTER_IDS.filter(isClientCharacter);
