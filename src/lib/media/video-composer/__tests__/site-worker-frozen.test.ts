/**
 * ADR-956 Δ42β · 2α · ADR-957 §3.32 — the worker drawing is frozen: every canvas call at five instants, with and without
 * speech, in two boxes, hashed (the owl's guard shape, `paint-mascot-layer.test.ts`).
 *
 * ⚠️ The frozen value is a CHARACTERISATION, measured on the first run of 2026-12-07 — not derived. It LOCKS the worker's
 * look: any later change of shape (e.g. Ε-1δ hair, Ε-2 skin tones) changes it on purpose, explicitly (plan Κ2).
 * The recorder logs calls and `fillStyle` only ⇒ `lineJoin` is invisible here; `mascot-skeleton-order-join.test.ts` proves it.
 */
import { fnv1a32 } from '@/lib/hash/fnv1a';
import { NESTOR_MASCOT_PALETTE } from '../mascot/characters/nestor-owl';
import { paintMascotLayer } from '../mascot/paint-mascot-layer';
import type { TimelineMascotLayer } from '../timeline-types';
import { recordingContext } from './mascot-painter-fixtures';

const WORKER: TimelineMascotLayer = {
  id: 'site-worker', kind: 'mascot', character: 'site-worker', box: { x: 0.2, y: 0.3, w: 0.6, h: 0.6 },
  palette: NESTOR_MASCOT_PALETTE, speech: [{ startSec: 0, endSec: 2, text: 'Καλώς ήρθατε' }],
};

describe('the worker drawing is frozen (ADR-956 Δ42β 2α — characterisation)', () => {
  it('every canvas call at five instants, with and without speech, hashes to the frozen value', () => {
    const log: string[] = [];
    for (const sec of [0, 0.05, 0.7, 1.9, 3.37]) {
      paintMascotLayer(recordingContext(log), WORKER, { x: 12, y: 34, w: 360, h: 640 }, sec);
      paintMascotLayer(recordingContext(log), { ...WORKER, id: 'site-worker-2', speech: undefined }, { x: 0, y: 0, w: 1080, h: 1920 }, sec);
    }
    // CHARACTERISATION — measured on the first approved run (2026-12-07, HEAD 96580fd85a); one rig coordinate changed ⇒ red.
    expect({ calls: log.length, hash: fnv1a32(log.join('\n')) }).toEqual({ calls: 1588, hash: 1795969408 });
  });
});
