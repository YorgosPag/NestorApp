/**
 * ADR-956 Δ42β · ADR-957 §3.32 — test fixtures for the mascot painter: the painter loaded on a vocabulary that returns
 * ANY rig (isolated module registry), so a skeleton feature can be tested without a registered character.
 * ONE helper for every painter test (eye scaling, draw order, line join) — no per-test copy (CHECK 3.28).
 */
import type { MascotRig } from '../mascot/mascot-rig';

type PainterModule = typeof import('../mascot/paint-mascot-layer');
type CharactersModule = typeof import('../mascot/mascot-characters');

const CHARACTERS = '../mascot/mascot-characters';

/** `paint-mascot-layer` loaded so that every character id resolves to `rig`. */
export function painterWithRig(rig: MascotRig): PainterModule {
  const holder: { module?: PainterModule } = {};
  jest.isolateModules(() => {
    jest.doMock(CHARACTERS, () => ({
      ...jest.requireActual<CharactersModule>(CHARACTERS),
      mascotCharacterOf: () => ({ audience: 'platform', rig }),
    }));
    holder.module = jest.requireActual<PainterModule>('../mascot/paint-mascot-layer');
  });
  if (holder.module === undefined) throw new Error('paint-mascot-layer not loaded');
  return holder.module;
}
