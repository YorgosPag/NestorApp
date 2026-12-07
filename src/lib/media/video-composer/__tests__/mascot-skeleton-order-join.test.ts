/**
 * ADR-956 Δ42β · ADR-957 §3.32 (commit Γ) — two skeleton features, as DATA of the rig (Spine/Rive: draw order belongs to
 * the skeleton, not to the painter): `limbsBehindBody` (which limbs are painted behind the body) and `MascotStroke.join`
 * (canvas `lineJoin`). Both optional; absent ⇒ today's behaviour, so the owl is bit-identical (its frozen guard lives in
 * `paint-mascot-layer.test.ts`). The guard does NOT see `lineJoin` (its recorder logs `fillStyle` only) — this file does.
 */
import { mascotPath, type MascotRig, type MascotStroke } from '../mascot/mascot-rig';
import type { TimelineCanvasContext, TimelineMascotLayer } from '../timeline-types';
import { painterWithRig } from './mascot-painter-fixtures';

const BODY = { fixed: '#00b000' } as const;
const LEFT = { fixed: '#100000' } as const;
const RIGHT = { fixed: '#200000' } as const;
const SQUARE = mascotPath('M0 0 h10 v10 h-10 z');
const V = mascotPath('M0 0 l5 5 l5 -5');

function rigWith(extra: Partial<MascotRig>, collarJoin?: NonNullable<MascotStroke['join']>): MascotRig {
  return {
    view: { x: 0, y: 0, w: 10, h: 10 },
    base: [],
    body: { pivot: { x: 5, y: 10 }, shapes: [{ geometry: SQUARE, fill: BODY }, { geometry: V, stroke: { ink: BODY, width: 2, join: collarJoin } }] },
    limbLeft: { pivot: { x: 2, y: 2 }, shapes: [{ geometry: SQUARE, fill: LEFT }] },
    limbRight: { pivot: { x: 8, y: 2 }, shapes: [{ geometry: SQUARE, fill: RIGHT }] },
    head: { pivot: { x: 5, y: 5 }, under: [], eyes: [{ centre: { x: 3, y: 3 }, radius: 1 }, { centre: { x: 7, y: 3 }, radius: 1 }], upperMouth: [], lowerMouth: { pivot: { x: 5, y: 6 }, shapes: [] }, over: [] },
    ...extra,
  };
}

/** Logs every `fillStyle` set and, at each `stroke()`, the `lineJoin` in force then. Starts with a non-default join. */
function joinRecorder(log: string[]): TimelineCanvasContext {
  const state: Record<string, unknown> = { fillStyle: '', strokeStyle: '', globalAlpha: 1, lineWidth: 1, lineCap: 'butt', lineJoin: 'round' };
  const saved: Record<string, unknown>[] = [];
  return new Proxy(state, {
    get: (obj, key: string) => {
      if (key === 'save') return () => { saved.push({ ...obj }); };
      if (key === 'restore') return () => { Object.assign(obj, saved.pop()); };
      if (key === 'stroke') return () => { log.push(`stroke:${String(obj.lineJoin)}`); };
      return key in obj ? obj[key] : () => undefined;
    },
    set: (obj, key: string, value: unknown) => { obj[key] = value; if (key === 'fillStyle') log.push(`fill:${String(value)}`); return true; },
  }) as unknown as TimelineCanvasContext;
}

const LAYER: TimelineMascotLayer = { id: 'm', kind: 'mascot', character: 'nestor-owl', box: { x: 0, y: 0, w: 1, h: 1 }, palette: { primary: '#123456', secondary: '#654321' } };

function paintLog(rig: MascotRig): string[] {
  const log: string[] = [];
  painterWithRig(rig).paintMascotLayer(joinRecorder(log), LAYER, { x: 0, y: 0, w: 100, h: 100 }, 0.7);
  return log;
}

describe('limbsBehindBody — draw order is data of the skeleton', () => {
  const at = (log: string[], ink: { fixed: string }) => log.indexOf(`fill:${ink.fixed}`);

  it('absent ⇒ today\'s order: body, then left, then right', () => {
    const log = paintLog(rigWith({}));
    expect(at(log, BODY)).toBeLessThan(at(log, LEFT));
    expect(at(log, LEFT)).toBeLessThan(at(log, RIGHT));
  });

  it('[limbLeft] ⇒ left behind the body, right still in front', () => {
    const log = paintLog(rigWith({ limbsBehindBody: ['limbLeft'] }));
    expect(at(log, LEFT)).toBeLessThan(at(log, BODY));
    expect(at(log, BODY)).toBeLessThan(at(log, RIGHT));
  });
});

describe('MascotStroke.join — canvas lineJoin, scoped to its shape', () => {
  it('a declared join is in force at its stroke', () => {
    expect(paintLog(rigWith({}, 'round')).filter((l) => l.startsWith('stroke:'))).toEqual(['stroke:round']);
  });

  it('absent ⇒ miter, even when the outer context was set to round (no leak in)', () => {
    expect(paintLog(rigWith({})).filter((l) => l.startsWith('stroke:'))).toEqual(['stroke:miter']);
  });
});
