/**
 * ADR-957 §3.18 — hiding the captions in the PREVIEW: `withoutCaptions` drops ONLY caption layers, keeps every
 * duration (⇒ the same frame count, the player keeps its frame), and returns the same object when nothing changes.
 */

import { timelineCaptionCues, withoutCaptions } from '../captions';
import { timelineFrameCount } from '../timeline-timing';
import type { TimelineTextLayer } from '../timeline-types';
import { chapter, scene, timeline } from './timeline-fixtures';

function text(id: string, value: string, extra: Partial<TimelineTextLayer> = {}): TimelineTextLayer {
  return {
    id, kind: 'text', text: value, box: { x: 0.1, y: 0.4, w: 0.8, h: 0.2 }, fontSize: 0.03, fontWeight: 400,
    color: '#fff', align: 'center', verticalAlign: 'middle', ...extra,
  };
}

describe('withoutCaptions', () => {
  it('drops caption layers only — titles stay, scenes and durations stay', () => {
    const tl = timeline([
      chapter('a', [scene('s1', 4, [text('name', 'ΑΚΜΗ'), text('c1', 'Πρώτο', { role: 'caption' })])]),
      chapter('b', [scene('s2', 5, [text('c2', 'Δεύτερο', { role: 'caption' })])]),
    ]);
    const hidden = withoutCaptions(tl);
    expect(hidden.chapters.map((c) => c.scenes.map((s) => s.layers.map((l) => l.id)))).toEqual([[['name']], [[]]]);
    expect(hidden.chapters.flatMap((c) => c.scenes.map((s) => s.durationSec))).toEqual([4, 5]);
    expect(timelineFrameCount(hidden)).toBe(timelineFrameCount(tl));
    expect(timelineCaptionCues(hidden)).toEqual([]);
  });

  it('returns the SAME timeline when there is no caption (stable identity, no re-render of the player)', () => {
    const tl = timeline([chapter('a', [scene('s1', 3, [text('name', 'ΑΚΜΗ')])])]);
    expect(withoutCaptions(tl)).toBe(tl);
  });

  it('does not mutate the input', () => {
    const tl = timeline([chapter('a', [scene('s1', 3, [text('c1', 'Ένα', { role: 'caption' })])])]);
    withoutCaptions(tl);
    expect(tl.chapters[0].scenes[0].layers).toHaveLength(1);
  });
});
