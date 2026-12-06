/**
 * ADR-957 §3.32 · ADR-956 Ε5 — the mascot painter: colour roles resolve from the layer palette, the owl fits whole
 * and centred in its box, every `save` is matched by a `restore`, and the frame painter routes the new layer and the
 * drafting-paper background to their painters. The recipe identifies a mascot by its character.
 */
import { layerBasis, readBasis } from '../recipe/recipe-basis';
import { NESTOR_MASCOT_PALETTE, OWL_VIEW } from '../mascot/owl-rig';
import { owlFitInBox, paintMascotLayer, resolveOwlInk } from '../mascot/paint-mascot-layer';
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

describe('resolveOwlInk', () => {
  it('roles come from the palette, fixed colours stay', () => {
    expect(resolveOwlInk('primary', NESTOR_MASCOT_PALETTE)).toBe('#1f4fbf');
    expect(resolveOwlInk('secondary', NESTOR_MASCOT_PALETTE)).toBe('#f2b632');
    expect(resolveOwlInk({ fixed: '#2a2f3a' }, NESTOR_MASCOT_PALETTE)).toBe('#2a2f3a');
  });

  it('the shade is the primary at 80 %, and a non-hex primary falls back to itself', () => {
    expect(resolveOwlInk('primary-shade', { primary: '#ff8000', secondary: '#000' })).toBe('rgb(204, 102, 0)');
    expect(resolveOwlInk('primary-shade', { primary: 'teal', secondary: '#000' })).toBe('teal');
  });
});

describe('owlFitInBox', () => {
  it('fits the owl whole, centred, keeping its proportions', () => {
    const box = { x: 100, y: 50, w: 400, h: 1000 };
    const fit = owlFitInBox(box);
    expect(fit.scale).toBeCloseTo(400 / OWL_VIEW.w, 9);
    const left = fit.x + OWL_VIEW.x * fit.scale;
    const top = fit.y + OWL_VIEW.y * fit.scale;
    expect(left).toBeCloseTo(100, 9);
    expect(top + (OWL_VIEW.h * fit.scale) / 2).toBeCloseTo(50 + 500, 9);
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

  it('another palette ⇒ the same drawing in other colours', () => {
    const log: string[] = [];
    paintMascotLayer(recordingContext(log), { ...OWL, palette: { primary: '#0f7a5c', secondary: '#f4e9d0' } }, { x: 0, y: 0, w: 360, h: 640 }, 0.7);
    expect(log).toContain('fillStyle=#0f7a5c');
    expect(log).not.toContain('fillStyle=#1f4fbf');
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
