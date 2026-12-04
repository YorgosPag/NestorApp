/**
 * ADR-957 §3.16 — cover suggestions: structure first (frames where every visible layer is at rest), pixels second
 * (bright before dark, sharper first).
 */

import {
  COVER_SUGGESTION_COUNT,
  coverCandidateFrames,
  rankCoverCandidates,
  type ScoredCoverCandidate,
} from '../cover-frame-candidates';
import type { TimelineRectLayer } from '../timeline-types';
import { chapter, scene, timeline } from './timeline-fixtures';

const FPS = 30;

function rect(id: string, extra: Partial<TimelineRectLayer> = {}): TimelineRectLayer {
  return { id, kind: 'rect', fill: '#fff', box: { x: 0.2, y: 0.3, w: 0.4, h: 0.2 }, ...extra };
}

function scored(frame: number, dark: boolean, sharpness: number): ScoredCoverCandidate {
  return { frame, dark, sharpness, chapterIndex: 0, sceneIndex: frame, sceneId: `s${frame}` };
}

describe('coverCandidateFrames', () => {
  it('one candidate per scene, in timeline order, each inside its own scene', () => {
    const tl = timeline([chapter('a', [scene('s1', 2), scene('s2', 2)]), chapter('b', [scene('s3', 1)])]);
    const found = coverCandidateFrames(tl);
    expect(found.map((c) => c.sceneId)).toEqual(['s1', 's2', 's3']);
    expect(found.map((c) => [c.chapterIndex, c.sceneIndex])).toEqual([[0, 0], [0, 1], [1, 0]]);
    expect(found[0].frame).toBeGreaterThanOrEqual(0);
    expect(found[0].frame).toBeLessThan(2 * FPS);
    expect(found[1].frame).toBeGreaterThanOrEqual(2 * FPS);
    expect(found[1].frame).toBeLessThan(4 * FPS);
  });

  it('never picks a frame where a layer is still fading in', () => {
    // Fade 0 → 1.5 s, rest 1.5 → 2 s: the candidate must fall inside the rest span.
    const fading = rect('fade', { enter: { kind: 'fade', durationSec: 1.5, easing: 'linear' } });
    const [candidate] = coverCandidateFrames(timeline([chapter('a', [scene('s', 2, [fading])])]));
    expect(candidate.frame / FPS).toBeGreaterThanOrEqual(1.5);
  });

  it('prefers the span that shows MORE layers over a longer span with a caption missing', () => {
    // 0–2.5 s: photo only (long). 2.5–3 s: photo + caption (short). Both at rest.
    const caption = rect('caption', { startSec: 2.5 });
    const [candidate] = coverCandidateFrames(timeline([chapter('a', [scene('s', 3, [rect('photo'), caption])])]));
    expect(candidate.frame / FPS).toBeGreaterThanOrEqual(2.5);
  });

  it('a scene that never settles still offers its middle frame', () => {
    const always = rect('moving', { enter: { kind: 'slide-up', durationSec: 5 } });
    const [candidate] = coverCandidateFrames(timeline([chapter('a', [scene('s', 2, [always])])]));
    expect(candidate.frame).toBe(Math.floor((2 * FPS - 1) / 2));
  });
});

describe('rankCoverCandidates', () => {
  it('bright before dark, then sharper first, at most three', () => {
    const ranked = rankCoverCandidates([
      scored(0, true, 900),
      scored(1, false, 10),
      scored(2, false, 50),
      scored(3, false, 30),
      scored(4, false, 5),
    ]);
    expect(ranked.map((c) => c.frame)).toEqual([2, 3, 1]);
    expect(ranked).toHaveLength(COVER_SUGGESTION_COUNT);
  });

  it('all dark ⇒ still offered (the video IS dark), sharpest first', () => {
    expect(rankCoverCandidates([scored(0, true, 1), scored(1, true, 2)]).map((c) => c.frame)).toEqual([1, 0]);
  });

  it('ties keep timeline order; a non-positive count gives nothing', () => {
    expect(rankCoverCandidates([scored(5, false, 1), scored(2, false, 1)]).map((c) => c.frame)).toEqual([2, 5]);
    expect(rankCoverCandidates([scored(0, false, 1)], 0)).toEqual([]);
  });
});
