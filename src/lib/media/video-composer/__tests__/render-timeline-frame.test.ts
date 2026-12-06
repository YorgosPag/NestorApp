import { missingTimelineAssets, timelineStructureProblems } from '../compose-timeline-video';
import { collectTimelineAssetIds, renderTimelineFrame } from '../render-timeline-frame';
import { TimelineCompositionError } from '../timeline-errors';
import type { TimelineAssets, TimelineCanvasContext, TimelineLayer } from '../timeline-types';
import { chapter, scene, timeline } from './timeline-fixtures';

/** Recording 2D context: text width = 10 px per character, every call logged. */
function recordingContext(): { ctx: TimelineCanvasContext; calls: string[] } {
  const calls: string[] = [];
  const record = (name: string) => (...args: unknown[]) => {
    calls.push(`${name}(${args.map(String).join(',')})`);
  };
  const target = {
    fillStyle: '', font: '', textAlign: 'left', textBaseline: 'alphabetic', globalAlpha: 1,
    measureText: (text: string) => ({ width: text.length * 10 }),
  };
  const ctx = new Proxy(target, {
    get: (obj, key: string) => (key in obj ? obj[key as keyof typeof obj] : record(key)),
  }) as unknown as TimelineCanvasContext;
  return { ctx, calls };
}

const SIZE = { width: 1000, height: 2000 };
const image = { source: {} as CanvasImageSource, width: 100, height: 100 };

const textLayer: TimelineLayer = {
  id: 't', kind: 'text', text: 'aaaa bbbb cccc', fontSize: 0.01, fontWeight: 700, color: '#fff',
  align: 'start', verticalAlign: 'top', box: { x: 0, y: 0, w: 0.1, h: 0.5 },
};

describe('renderTimelineFrame (ADR-957 Φ2 · Δ20α)', () => {
  it('paints the background and wraps text with the shared wrap (box 100 px ⇒ 10 chars per line)', () => {
    const { ctx, calls } = recordingContext();
    renderTimelineFrame(ctx, timeline([chapter('c', [scene('s', 2, [textLayer])])]), 0.5, SIZE, new Map());
    expect(calls).toContain('fillRect(0,0,1000,2000)');
    const lines = calls.filter((c) => c.startsWith('fillText('));
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.every((c) => c.split(',')[0].length - 'fillText('.length <= 10)).toBe(true);
  });

  it('a layer outside its window is not painted', () => {
    const { ctx, calls } = recordingContext();
    const late: TimelineLayer = { ...textLayer, startSec: 1.5 };
    renderTimelineFrame(ctx, timeline([chapter('c', [scene('s', 2, [late])])]), 0.5, SIZE, new Map());
    expect(calls.some((c) => c.startsWith('fillText('))).toBe(false);
  });

  it('same inputs ⇒ same calls (deterministic)', () => {
    const tl = timeline([chapter('c', [scene('s', 2, [textLayer])])]);
    const a = recordingContext();
    const b = recordingContext();
    renderTimelineFrame(a.ctx, tl, 1, SIZE, new Map());
    renderTimelineFrame(b.ctx, tl, 1, SIZE, new Map());
    expect(a.calls).toEqual(b.calls);
  });

  it('missing asset fails with a typed error, never paints half a frame silently', () => {
    const { ctx } = recordingContext();
    const img: TimelineLayer = { id: 'i', kind: 'image', assetId: 'logo', fit: 'contain', box: { x: 0, y: 0, w: 1, h: 1 } };
    const tl = timeline([chapter('c', [scene('s', 2, [img])])]);
    expect(() => renderTimelineFrame(ctx, tl, 0, SIZE, new Map())).toThrow(TimelineCompositionError);
    const assets: TimelineAssets = new Map([['logo', image]]);
    expect(() => renderTimelineFrame(ctx, tl, 0, SIZE, assets)).not.toThrow();
  });

  it('collects every asset once; reports missing assets and broken structure', () => {
    const bg = { ...scene('s', 1), background: { kind: 'image' as const, assetId: 'bg', fit: 'cover' as const } };
    const img: TimelineLayer = { id: 'i', kind: 'image', assetId: 'bg', fit: 'cover', box: { x: 0, y: 0, w: 1, h: 1 } };
    const tl = timeline([chapter('c', [bg, scene('s2', 0, [img])])]);
    expect(collectTimelineAssetIds(tl)).toEqual(['bg']);
    expect(missingTimelineAssets(tl, new Map())).toEqual(['bg']);
    expect(timelineStructureProblems(tl).map((p) => [p.code, p.subject])).toEqual([['invalid-duration', 's2']]);
    expect(timelineStructureProblems(timeline([])).map((p) => p.code)).toEqual(['empty-timeline']);
  });
});

describe('renderTimelineFrame — turned layers (ADR-957 §3.30 Κ2)', () => {
  const plate: TimelineLayer = { id: 'r', kind: 'rect', fill: '#123456', box: { x: 0.1, y: 0.1, w: 0.2, h: 0.1 } };
  const paint = (layer: TimelineLayer) => {
    const rec = recordingContext();
    renderTimelineFrame(rec.ctx, timeline([chapter('c', [scene('s', 2, [layer])])]), 0.5, SIZE, new Map());
    return rec.calls;
  };

  it('rotation absent or 0 ⇒ the SAME calls, and no transform at all', () => {
    const plain = paint(plate);
    expect(paint({ ...plate, rotation: 0 })).toEqual(plain);
    expect(plain.some((c) => c.startsWith('transform('))).toBe(false);
  });

  it('a turned layer gets ONE transform about its pixel centre, before it is painted; the painter stays unturned', () => {
    const calls = paint({ ...plate, rotation: 90 });
    const transforms = calls.filter((c) => c.startsWith('transform('));
    expect(transforms).toHaveLength(1);
    // Box in pixels: x 100..300, y 200..400 ⇒ centre (200, 300). A quarter turn about it: x′ = −y + 500, y′ = x + 100.
    const [a, b, c, d, e, f] = transforms[0].slice('transform('.length, -1).split(',').map(Number);
    [[a, 0], [b, 1], [c, -1], [d, 0], [e, 500], [f, 100]].forEach(([got, want]) => expect(got).toBeCloseTo(want, 9));
    const turnAt = calls.indexOf(transforms[0]);
    const unturned = paint(plate).filter((call) => !call.startsWith('transform('));
    expect(calls.filter((call) => !call.startsWith('transform('))).toEqual(unturned);
    expect(calls.lastIndexOf('fill()')).toBeGreaterThan(turnAt);
  });
});
