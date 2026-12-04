/**
 * ADR-957 §3.17 — filmstrip tiles: one frame per equal slice, the frame AT REST nearest the slice centre, never
 * across a scene cut or outside the slice.
 */

import { filmstripFrames, frameAtRatio } from '../filmstrip-frames';
import type { TimelineRectLayer } from '../timeline-types';
import { chapter, scene, timeline } from './timeline-fixtures';

const FPS = 30;

function rect(id: string, extra: Partial<TimelineRectLayer> = {}): TimelineRectLayer {
  return { id, kind: 'rect', fill: '#fff', box: { x: 0.2, y: 0.3, w: 0.4, h: 0.2 }, ...extra };
}

describe('filmstripFrames', () => {
  it('one frame per tile, ascending, each inside its own slice', () => {
    const tl = timeline([chapter('a', [scene('s1', 2), scene('s2', 2)])]); // 120 frames, nothing moves
    const frames = filmstripFrames(tl, 4);
    expect(frames).toHaveLength(4);
    frames.forEach((frame, i) => {
      expect(frame).toBeGreaterThanOrEqual(i * 30);
      expect(frame).toBeLessThan((i + 1) * 30);
    });
  });

  it('a static timeline shows each slice centre', () => {
    expect(filmstripFrames(timeline([chapter('a', [scene('s', 2)])]), 2)).toEqual([15, 45]);
  });

  it('a tile over a fade moves to the nearest frame at rest in its slice', () => {
    // One 2 s scene; fade 0 → 1 s. Two tiles: [0, 30) all fading → centre; [30, 60) at rest → its centre.
    const fading = rect('fade', { enter: { kind: 'fade', durationSec: 1, easing: 'linear' } });
    const [first, second] = filmstripFrames(timeline([chapter('a', [scene('s', 2, [fading])])]), 2);
    expect(first).toBe(15);
    expect(second).toBe(45);
    // One tile over the whole scene: centre 30 is the first frame at rest.
    const [only] = filmstripFrames(timeline([chapter('a', [scene('s', 2, [fading])])]), 1);
    expect(only / FPS).toBeGreaterThanOrEqual(1);
  });

  it('never crosses a scene cut to find a frame at rest', () => {
    // s1 (1 s) moves the whole time; s2 (1 s) is at rest. One tile spans both, centre frame 30 = s2's first frame
    // ⇒ it stays in s2. With the centre inside s1, it must NOT jump into s2.
    const moving = rect('moving', { enter: { kind: 'slide-up', durationSec: 5 } });
    const tl = timeline([chapter('a', [scene('s1', 1.5, [moving]), scene('s2', 0.5)])]); // 60 frames, cut at 45
    const [only] = filmstripFrames(tl, 1);
    expect(only).toBe(30); // centre, in s1, no frame at rest in s1 ⇒ centre
  });

  it('handles one tile and more tiles than frames', () => {
    const tl = timeline([chapter('a', [scene('s', 0.1)])]); // 3 frames
    expect(filmstripFrames(tl, 1)).toHaveLength(1);
    const many = filmstripFrames(tl, 10);
    expect(many).toHaveLength(10);
    many.forEach((frame) => {
      expect(frame).toBeGreaterThanOrEqual(0);
      expect(frame).toBeLessThan(3);
    });
    expect(filmstripFrames(tl, 0)).toHaveLength(1);
  });
});

describe('frameAtRatio', () => {
  it('maps a pointer ratio onto a frame, clamped', () => {
    expect(frameAtRatio(0, 120)).toBe(0);
    expect(frameAtRatio(0.5, 120)).toBe(60);
    expect(frameAtRatio(1, 120)).toBe(119);
    expect(frameAtRatio(-1, 120)).toBe(0);
    expect(frameAtRatio(2, 120)).toBe(119);
    expect(frameAtRatio(Number.NaN, 120)).toBe(0);
  });
});
