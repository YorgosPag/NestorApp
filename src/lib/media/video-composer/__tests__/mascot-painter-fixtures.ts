/**
 * ADR-956 Δ42β · ADR-957 §3.32 — test fixtures for the mascot painter: the painter loaded on a vocabulary that returns
 * ANY rig (isolated module registry), so a skeleton feature can be tested without a registered character.
 * ONE helper for every painter test (eye scaling, draw order, line join) — no per-test copy (CHECK 3.28).
 */
import type { MascotRig } from '../mascot/mascot-rig';
import type { TimelineCanvasContext } from '../timeline-types';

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

export function recordingContext(log: string[]): TimelineCanvasContext {
  const target: Record<string, unknown> = { fillStyle: '', strokeStyle: '', globalAlpha: 1, lineWidth: 1, lineCap: 'butt' };
  return new Proxy(target, {
    get: (obj, key: string) => (key in obj ? obj[key] : (...args: unknown[]) => { log.push(`${key}(${args.map(String).join(',')})`); }),
    set: (obj, key: string, value: unknown) => { obj[key] = value; if (key === 'fillStyle') log.push(`fillStyle=${String(value)}`); return true; },
  }) as unknown as TimelineCanvasContext;
}
