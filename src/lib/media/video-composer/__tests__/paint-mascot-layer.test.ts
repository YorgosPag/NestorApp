/**
 * ADR-957 §3.32 · ADR-956 Ε5 · Δ42 — the mascot painter: colour roles resolve from the layer palette, a character fits whole
 * and centred in its box, every `save` is matched by a `restore`, and the frame painter routes the new layer and the
 * drafting-paper background to their painters. The recipe identifies a mascot by its character.
 */
import { fnv1a32 } from '@/lib/hash/fnv1a';
import { layerBasis, readBasis } from '../recipe/recipe-basis';
import { NESTOR_MASCOT_PALETTE, NESTOR_OWL_RIG } from '../mascot/characters/nestor-owl';
import { mascotFitInBox, paintMascotLayer, resolveMascotInk } from '../mascot/paint-mascot-layer';
import { paintDraftingPaper, DRAFTING_PAPER } from '../paint-drafting-paper';
import { renderTimelineFrame } from '../render-timeline-frame';
import type { TimelineCanvasContext, TimelineMascotLayer } from '../timeline-types';
import { chapter, scene, timeline } from './timeline-fixtures';

function recordingContext(log: string[]): TimelineCanvasContext {
  const target: Record<string, unknown> = { fillStyle: '', strokeStyle: '', globalAlpha: 1, lineWidth: 1, lineCap: 'butt' };
  return new Proxy(target, {
    get: (obj, key: string) => (key in obj ? obj[key] : (...args: unknown[]) => { log.push(`${key}(${args.map(String).join(',')})`); }),
    set: (obj, key: string, value: unknown) => { obj[key] = value; if (key === 'fillStyle') log.push(`fillStyle=${String(value)}`); return true; },
  }) as unknown as TimelineCanvasContext;
}

const OWL: TimelineMascotLayer = {
  id: 'owl', kind: 'mascot', character: 'nestor-owl', box: { x: 0.2, y: 0.3, w: 0.6, h: 0.6 },
  palette: NESTOR_MASCOT_PALETTE, speech: [{ startSec: 0, endSec: 2, text: 'Καλώς ήρθατε' }],
};

describe('resolveMascotInk', () => {
  it('roles come from the palette, fixed colours stay', () => {
    expect(resolveMascotInk('primary', NESTOR_MASCOT_PALETTE)).toBe('#1f4fbf');
    expect(resolveMascotInk('secondary', NESTOR_MASCOT_PALETTE)).toBe('#f2b632');
    expect(resolveMascotInk({ fixed: '#2a2f3a' }, NESTOR_MASCOT_PALETTE)).toBe('#2a2f3a');
  });

  it('the shade is the primary at 80 %, and a non-hex primary falls back to itself', () => {
    expect(resolveMascotInk('primary-shade', { primary: '#ff8000', secondary: '#000' })).toBe('rgb(204, 102, 0)');
    expect(resolveMascotInk('primary-shade', { primary: 'teal', secondary: '#000' })).toBe('teal');
  });
});

describe('mascotFitInBox', () => {
  it('fits the character whole, centred, keeping its proportions', () => {
    const box = { x: 100, y: 50, w: 400, h: 1000 };
    const view = NESTOR_OWL_RIG.view;
    const fit = mascotFitInBox(view, box);
    expect(fit.scale).toBeCloseTo(400 / view.w, 9);
    const left = fit.x + view.x * fit.scale;
    const top = fit.y + view.y * fit.scale;
    expect(left).toBeCloseTo(100, 9);
    expect(top + (view.h * fit.scale) / 2).toBeCloseTo(50 + 500, 9);
  });
});

describe('paintMascotLayer', () => {
  it('paints with the palette and leaves the context as it found it', () => {
    const log: string[] = [];
    paintMascotLayer(recordingContext(log), OWL, { x: 0, y: 0, w: 360, h: 640 }, 0.7);
    expect(log.filter((l) => l.startsWith('save(')).length).toBe(log.filter((l) => l.startsWith('restore(')).length);
    expect(log).toContain('fillStyle=#1f4fbf');
    expect(log).toContain('fillStyle=#f2b632');
    expect(log.filter((l) => l.startsWith('fill(')).length).toBeGreaterThan(10);
  });

  it('a character outside the vocabulary (stored data) paints nothing — never a stand-in (Δ42α)', () => {
    const log: string[] = [];
    const stray = { ...OWL, character: 'robot' } as unknown as TimelineMascotLayer;
    paintMascotLayer(recordingContext(log), stray, { x: 0, y: 0, w: 360, h: 640 }, 0.7);
    expect(log).toEqual([]);
  });

  it('another palette ⇒ the same drawing in other colours', () => {
    const log: string[] = [];
    paintMascotLayer(recordingContext(log), { ...OWL, palette: { primary: '#0f7a5c', secondary: '#f4e9d0' } }, { x: 0, y: 0, w: 360, h: 640 }, 0.7);
    expect(log).toContain('fillStyle=#0f7a5c');
    expect(log).not.toContain('fillStyle=#1f4fbf');
  });
});

describe('the owl drawing is frozen (ADR-956 Δ42β step 1: skeleton split ⇒ bit-identical)', () => {
  it('every canvas call at five instants, with and without speech, hashes to the frozen value', () => {
    const log: string[] = [];
    for (const sec of [0, 0.05, 0.7, 1.9, 3.37]) {
      paintMascotLayer(recordingContext(log), OWL, { x: 12, y: 34, w: 360, h: 640 }, sec);
      paintMascotLayer(recordingContext(log), { ...OWL, id: 'owl-2', speech: undefined }, { x: 0, y: 0, w: 1080, h: 1920 }, sec);
    }
    expect({ calls: log.length, hash: fnv1a32(log.join('\n')) }).toEqual({ calls: 1656, hash: 1688099842 });
  });
});

describe('the eye scales its offsets and gaze with its radius (ADR-956 Δ42β · Live2D/Rive normalised eye)', () => {
  type PainterModule = typeof import('../mascot/paint-mascot-layer');
  type CharactersModule = typeof import('../mascot/mascot-characters');
  const CHARACTERS = '../mascot/mascot-characters';
  const LEFT_EYE = NESTOR_OWL_RIG.head.eyes[0].centre;
  const RIGHT_EYE = NESTOR_OWL_RIG.head.eyes[1].centre;

  /** The owl with both eyes at `radius`: the painter loaded on a vocabulary that returns that rig. */
  function painterWithEyes(radius: number): PainterModule {
    const rig = { ...NESTOR_OWL_RIG, head: { ...NESTOR_OWL_RIG.head, eyes: [{ centre: LEFT_EYE, radius }, { centre: RIGHT_EYE, radius }] as const } };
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

  /** Offsets from the left eye's centre of its pupil and highlight discs, read from the canvas calls. */
  function leftEyeOffsets(radius: number, sec: number): { pupil: readonly number[]; glint: readonly number[] } {
    const log: string[] = [];
    painterWithEyes(radius).paintMascotLayer(recordingContext(log), OWL, { x: 0, y: 0, w: 360, h: 640 }, sec);
    const discAt = (r: number) => {
      const call = log.find((l) => l.startsWith('ellipse(') && l.split(',')[2] === String(r) && l.split(',')[3] === String(r));
      if (call === undefined) throw new Error(`no disc of radius ${r}`);
      const [cx, cy] = call.slice('ellipse('.length).split(',').map(Number);
      return [cx - LEFT_EYE.x, cy - LEFT_EYE.y];
    };
    return { pupil: discAt(radius * 0.48), glint: discAt(radius * 0.16) };
  }

  it('an eye of half the reference radius moves its pupil and highlight exactly half as far', () => {
    for (const sec of [0.7, 1.9, 3.37]) {
      const big = leftEyeOffsets(24, sec);
      const small = leftEyeOffsets(12, sec);
      expect(Math.abs(big.pupil[0])).toBeGreaterThan(0);
      small.pupil.forEach((d, i) => expect(d).toBeCloseTo(big.pupil[i] / 2, 9));
      small.glint.forEach((d, i) => expect(d).toBeCloseTo(big.glint[i] / 2, 9));
    }
  });
});

describe('paintDraftingPaper', () => {
  it('paper first, then grid, then the floor band from its fraction of the height', () => {
    const log: string[] = [];
    paintDraftingPaper(recordingContext(log), { x: 0, y: 0, w: 1080, h: 1920 }, '#1f4fbf');
    expect(log[1]).toBe(`fillStyle=${DRAFTING_PAPER.paper}`);
    expect(log[2]).toBe('fillRect(0,0,1080,1920)');
    expect(log).toContain(`fillRect(0,${1920 * DRAFTING_PAPER.floorTop},1080,${1920 - 1920 * DRAFTING_PAPER.floorTop})`);
    expect(log.filter((l) => l === 'stroke()')).toHaveLength(2);
  });
});

describe('the ONE frame painter routes the mascot and the paper (Δ20α)', () => {
  const reel = (layer: TimelineMascotLayer) => timeline([chapter('c', [{
    ...scene('s', 4, [layer]), background: { kind: 'drafting-paper', tint: '#1f4fbf' },
  }])]);
  const frameAt = (sec: number) => {
    const log: string[] = [];
    renderTimelineFrame(recordingContext(log), reel(OWL), sec, { width: 1080, height: 1920 }, new Map());
    return log;
  };

  it('paints the paper, then the owl in its palette (never as a rectangle)', () => {
    const log = frameAt(0.7);
    expect(log).toContain(`fillStyle=${DRAFTING_PAPER.paper}`);
    expect(log).toContain('fillStyle=#1f4fbf');
    expect(log).toContain('fillStyle=#f2b632');
    expect(log).not.toContain('fillStyle=undefined');
  });

  it('the pose follows the scene time: two instants ⇒ two different frames, one instant ⇒ the same frame', () => {
    expect(frameAt(0.7)).toEqual(frameAt(0.7));
    expect(frameAt(0.7)).not.toEqual(frameAt(1.9));
  });
});

describe('recipe basis of a mascot', () => {
  it('is its character, and reads back as a mascot', () => {
    const basis = layerBasis(OWL, {});
    expect(basis).toBe('mascot:nestor-owl');
    expect(readBasis(basis)).toEqual({ kind: 'mascot', value: 'nestor-owl' });
  });
});
