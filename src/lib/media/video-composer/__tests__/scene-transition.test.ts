/**
 * ADR-957 §3.21 (Κ1) — scene transitions: handles model centred on the cut, held layers, looks per kind, the ONE
 * duration limit, and the painter compositing a partly transparent scene through the ONE scratch canvas.
 */
import { layerAppearanceAt } from '../layer-animation';
import { renderTimelineFrame } from '../render-timeline-frame';
import {
  effectiveTransitionSec,
  frameCompositionAt,
  isInSceneTransition,
  sceneBoxOnFrame,
  sceneTransitionLooks,
  SCENE_AT_REST,
} from '../scene-transition';
import { sceneCutFrames, timelineChapterMarkers, timelineDurationSec, timelineSceneSpans } from '../timeline-timing';
import type { SceneTransition, TimelineCanvasContext, TimelineLayer, TimelineScene } from '../timeline-types';
import { chapter, scene, timeline } from './timeline-fixtures';

jest.mock('../frame-canvas', () => {
  const actual = jest.requireActual('../frame-canvas');
  return { ...actual, sceneScratchCanvas: jest.fn() };
});
const frameCanvas = jest.requireMock('../frame-canvas') as { sceneScratchCanvas: jest.Mock };

const logo: TimelineLayer = { id: 'logo', kind: 'rect', fill: '#fff', box: { x: 0.4, y: 0.4, w: 0.2, h: 0.2 } };

function withIn(s: TimelineScene, transitionIn: SceneTransition): TimelineScene {
  return { ...s, transitionIn };
}

const linearFade: SceneTransition = { kind: 'crossfade', durationSec: 1, easing: 'linear' };
/** a (2 s, logo) → b (3 s, crossfade 1 s) ⇒ transition over [1.5, 2.5). */
const faded = timeline([chapter('c', [scene('a', 2, [logo]), withIn(scene('b', 3, [logo]), linearFade)])]);
const plain = timeline([chapter('c', [scene('a', 2, [logo]), scene('b', 3, [logo])])]);

describe('scene transitions — handles model (ADR-957 §3.21)', () => {
  it('scene spans: the ONE sum of scene starts, across chapters', () => {
    const spans = timelineSceneSpans(timeline([chapter('x', [scene('a', 2), scene('b', 3)]), chapter('y', [scene('c', 1)])]));
    expect(spans.map((s) => [s.chapterIndex, s.sceneIndex, s.scene.id, s.startSec])).toEqual([
      [0, 0, 'a', 0], [0, 1, 'b', 2], [1, 0, 'c', 5],
    ]);
  });

  it('the video keeps its length, its cuts and its chapters', () => {
    expect(timelineDurationSec(faded)).toBe(timelineDurationSec(plain));
    expect(sceneCutFrames(faded)).toEqual(sceneCutFrames(plain));
    expect(timelineChapterMarkers(faded)).toEqual(timelineChapterMarkers(plain));
  });

  it('runs centred on the cut: one scene outside [cut − d/2, cut + d/2), two inside', () => {
    expect(frameCompositionAt(faded, 1.49)?.scenes).toHaveLength(1);
    expect(frameCompositionAt(faded, 1.5)?.scenes).toHaveLength(2);
    expect(frameCompositionAt(faded, 2.49)?.scenes).toHaveLength(2);
    expect(frameCompositionAt(faded, 2.5)?.scenes).toHaveLength(1);
    expect(isInSceneTransition(faded, 2)).toBe(true);
    expect(isInSceneTransition(plain, 2)).toBe(false);
  });

  it('progress: the incoming scene fades in linearly across the window', () => {
    expect(frameCompositionAt(faded, 1.75)?.scenes[1].look.opacity).toBeCloseTo(0.25);
    expect(frameCompositionAt(faded, 2)?.scenes[1].look.opacity).toBeCloseTo(0.5);
    expect(frameCompositionAt(faded, 2.25)?.scenes[1].look.opacity).toBeCloseTo(0.75);
  });

  it('holds the scene edge: scene time is clamped, so a logo without exit fades WITH its scene', () => {
    const [outgoing, incoming] = frameCompositionAt(faded, 2.25)?.scenes ?? [];
    expect(outgoing.position.scene.id).toBe('a');
    expect(outgoing.position.localSec).toBe(2);
    expect(incoming.position.localSec).toBeCloseTo(0.25);
    expect(layerAppearanceAt(logo, outgoing.position.localSec, 2)?.opacity).toBe(1);
    const before = frameCompositionAt(faded, 1.75)?.scenes[1];
    expect(before?.position.localSec).toBe(0);
  });

  it('none / cut ⇒ no transition; the length is limited to the shorter neighbour', () => {
    const a = scene('a', 2);
    expect(effectiveTransitionSec(a, scene('b', 3))).toBe(0);
    expect(effectiveTransitionSec(a, withIn(scene('b', 3), { kind: 'cut', durationSec: 1 }))).toBe(0);
    expect(effectiveTransitionSec(a, withIn(scene('b', 3), { kind: 'crossfade', durationSec: 9 }))).toBe(2);
    expect(effectiveTransitionSec(a, withIn(scene('b', 0.5), { kind: 'crossfade', durationSec: 9 }))).toBe(0.5);
    expect(effectiveTransitionSec(a, withIn(scene('b', 3), { kind: 'crossfade', durationSec: Number.NaN }))).toBe(0);
  });

  it('the first scene has nothing to transition from', () => {
    const first = timeline([chapter('c', [withIn(scene('a', 2), linearFade), scene('b', 2)])]);
    expect(frameCompositionAt(first, 0)?.scenes).toHaveLength(1);
  });

  it('crosses chapter boundaries like any other cut', () => {
    const across = timeline([chapter('x', [scene('a', 2)]), chapter('y', [withIn(scene('b', 2), linearFade)])]);
    const scenes = frameCompositionAt(across, 2)?.scenes ?? [];
    expect(scenes.map((s) => s.position.chapterIndex)).toEqual([0, 1]);
  });
});

describe('scene transition looks', () => {
  it('dip to black: outgoing under a darkening veil, then incoming from under it', () => {
    expect(sceneTransitionLooks('dip-black', 0.25)).toEqual({
      outgoing: SCENE_AT_REST, incoming: { ...SCENE_AT_REST, opacity: 0 }, veil: { color: '#000000', opacity: 0.5 },
    });
    expect(sceneTransitionLooks('dip-white', 0.75).incoming.opacity).toBe(1);
    expect(sceneTransitionLooks('dip-white', 0.75).veil).toEqual({ color: '#ffffff', opacity: 0.5 });
  });

  it('wipe reveals the incoming from the left; slide pushes both; zoom grows out, settles in', () => {
    expect(sceneTransitionLooks('wipe', 0.3).incoming.clip).toEqual({ x: 0, y: 0, w: 0.3, h: 1 });
    const slide = sceneTransitionLooks('slide', 0.25);
    expect([slide.outgoing.dx, slide.incoming.dx]).toEqual([-0.25, 0.75]);
    const zoom = sceneTransitionLooks('zoom', 0.5);
    expect(zoom.outgoing.scale).toBeCloseTo(1.125);
    expect(zoom.incoming).toMatchObject({ opacity: 0.5, scale: 1.125 });
  });
});

describe('sceneBoxOnFrame', () => {
  const box = { x: 0.4, y: 0.4, w: 0.2, h: 0.2 };
  it('at rest ⇒ the box itself; offset and scale about the frame centre', () => {
    expect(sceneBoxOnFrame(box, SCENE_AT_REST)).toEqual(box);
    expect(sceneBoxOnFrame(box, { ...SCENE_AT_REST, dx: -0.5 })?.x).toBeCloseTo(-0.1);
    const scaled = sceneBoxOnFrame(box, { ...SCENE_AT_REST, scale: 2 });
    expect(scaled?.x).toBeCloseTo(0.3);
    expect(scaled?.w).toBeCloseTo(0.4);
  });
  it('clipped to the visible part; nothing visible ⇒ null', () => {
    expect(sceneBoxOnFrame(box, { ...SCENE_AT_REST, clip: { x: 0, y: 0, w: 0.5, h: 1 } })?.w).toBeCloseTo(0.1);
    expect(sceneBoxOnFrame(box, { ...SCENE_AT_REST, clip: { x: 0, y: 0, w: 0.3, h: 1 } })).toBeNull();
  });
});

/** Recording 2D context: every call and every `globalAlpha` write logged, in order. */
function recordingContext(name: string, log: string[]): TimelineCanvasContext {
  const target: Record<string, unknown> = { fillStyle: '', font: '', textAlign: 'left', textBaseline: 'alphabetic' };
  let alpha = 1;
  return new Proxy(target, {
    get: (obj, key: string) => {
      if (key === 'globalAlpha') return alpha;
      if (key === 'canvas') return { width: 100, height: 200, name };
      if (key in obj) return obj[key];
      return (...args: unknown[]) => log.push(`${name}.${key}(${args.map((a) => (typeof a === 'object' ? 'obj' : String(a))).join(',')})`);
    },
    set: (obj, key: string, value: unknown) => {
      if (key === 'globalAlpha') {
        alpha = value as number;
        log.push(`${name}.alpha=${value}`);
      } else obj[key] = value;
      return true;
    },
  }) as unknown as TimelineCanvasContext;
}

describe('renderTimelineFrame inside a transition', () => {
  const SIZE = { width: 100, height: 200 };

  it('outside a transition paints exactly as before (no scratch, no scene transform)', () => {
    const a: string[] = [];
    const b: string[] = [];
    renderTimelineFrame(recordingContext('f', a), faded, 0.5, SIZE, new Map());
    renderTimelineFrame(recordingContext('f', b), plain, 0.5, SIZE, new Map());
    expect(a).toEqual(b);
    expect(a.some((c) => c.includes('translate') || c.includes('drawImage'))).toBe(false);
  });

  it('a crossfade paints the outgoing scene, then the incoming one OPAQUE on the scratch, blended as a whole', () => {
    const log: string[] = [];
    const scratchCtx = recordingContext('s', log);
    frameCanvas.sceneScratchCanvas.mockReturnValue({ canvas: { width: 100, height: 200 }, ctx: scratchCtx });
    renderTimelineFrame(recordingContext('f', log), faded, 2, SIZE, new Map());
    expect(frameCanvas.sceneScratchCanvas).toHaveBeenCalledWith(100, 200);
    const scratchPaint = log.findIndex((c) => c.startsWith('s.fillRect'));
    const blend = log.indexOf('f.alpha=0.5');
    const draw = log.findIndex((c) => c.startsWith('f.drawImage'));
    expect(scratchPaint).toBeGreaterThan(-1);
    expect(blend).toBeGreaterThan(scratchPaint);
    expect(draw).toBeGreaterThan(blend);
    // The incoming scene's own layers are painted on the scratch at full opacity — never pre-multiplied.
    expect(log.filter((c) => c.startsWith('s.alpha=')).every((c) => c === 's.alpha=1')).toBe(true);
  });

  it('a dip paints a veil over the whole frame', () => {
    const dip = timeline([chapter('c', [scene('a', 2), withIn(scene('b', 2), { kind: 'dip-black', durationSec: 1, easing: 'linear' })])]);
    const log: string[] = [];
    renderTimelineFrame(recordingContext('f', log), dip, 1.75, SIZE, new Map());
    expect(log).toContain('f.alpha=0.5');
    expect(log[log.length - 2]).toBe('f.fillRect(0,0,100,200)');
  });
});
