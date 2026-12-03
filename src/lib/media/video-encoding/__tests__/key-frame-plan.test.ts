/** ADR-957 §3.13 — the key-frame plan of the shared encoder. */

import { keyFrameIntervalFrames, planKeyFrames } from '../key-frame-plan';

function maxGap(plan: readonly number[], frameCount: number): number {
  const edges = [...plan, frameCount];
  let gap = 0;
  for (let i = 1; i < edges.length; i++) gap = Math.max(gap, edges[i] - edges[i - 1]);
  return gap;
}

describe('planKeyFrames (ADR-957 §3.13)', () => {
  it('without cuts: the plain interval from frame 0 (the 3D export keeps its 1″ rhythm)', () => {
    expect(planKeyFrames({ frameCount: 95, fps: 30, intervalSec: 1 })).toEqual([0, 30, 60, 90]);
  });

  it('every scene cut is a key frame', () => {
    const plan = planKeyFrames({ frameCount: 300, fps: 30, intervalSec: 1, requiredKeyFrames: [47, 147, 263] });
    expect(plan).toEqual(expect.arrayContaining([0, 47, 147, 263]));
  });

  it('no key frame a few frames before a cut: the grid would give 30 + 33, the plan spreads evenly', () => {
    // cut at 33 ⇒ the gap 0…33 (> 30) needs ONE extra key frame, placed in the middle, not at 30.
    const plan = planKeyFrames({ frameCount: 40, fps: 30, intervalSec: 1, requiredKeyFrames: [33] });
    expect(plan).toEqual([0, 17, 33]);
  });

  it('a cut resets the interval (x264 keyint after scenecut)', () => {
    const plan = planKeyFrames({ frameCount: 100, fps: 30, intervalSec: 1, requiredKeyFrames: [20] });
    expect(plan).toEqual([0, 20, 50, 80]);
  });

  it('never a gap above the interval, for every interval and any cuts', () => {
    const cuts = [11, 12, 97, 180, 181, 239, 402];
    for (const intervalSec of [0.5, 1, 2]) {
      const plan = planKeyFrames({ frameCount: 450, fps: 30, intervalSec, requiredKeyFrames: cuts });
      expect(maxGap(plan, 450)).toBeLessThanOrEqual(keyFrameIntervalFrames(30, intervalSec));
      expect([...plan].sort((a, b) => a - b)).toEqual(plan);
      expect(new Set(plan).size).toBe(plan.length);
    }
  });

  it('resume: the first encoded frame is a key frame; cuts before it and out of range are ignored', () => {
    const plan = planKeyFrames({
      frameCount: 90,
      fps: 30,
      intervalSec: 1,
      startFrameIndex: 25,
      requiredKeyFrames: [10, 25, 40, 40, 90, 500, -3, 1.5],
    });
    expect(plan).toEqual([25, 40, 70]);
  });

  it('an interval shorter than one frame means every frame is a key frame, never zero or a loop', () => {
    expect(keyFrameIntervalFrames(30, 0.001)).toBe(1);
    expect(planKeyFrames({ frameCount: 4, fps: 30, intervalSec: 0.001 })).toEqual([0, 1, 2, 3]);
  });

  it('nothing to encode ⇒ no key frame', () => {
    expect(planKeyFrames({ frameCount: 10, fps: 30, intervalSec: 1, startFrameIndex: 10 })).toEqual([]);
  });
});
