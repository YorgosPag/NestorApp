/**
 * ADR-957 §3.16 — «which layers are under the platform's UI RIGHT NOW, and where?» (the preview outline).
 * Same intrusion test as `safeZoneIssues` (one helper), so the two answers cannot disagree.
 */

import { safeZoneIntrusionsAt, safeZoneIssues } from '../safe-zone-check';
import type { TimelineRectLayer } from '../timeline-types';
import { chapter, scene, timeline } from './timeline-fixtures';

function rect(id: string, box: TimelineRectLayer['box'], extra: Partial<TimelineRectLayer> = {}): TimelineRectLayer {
  return { id, kind: 'rect', fill: '#fff', box, ...extra };
}

const lowerThird = rect('lower', { x: 0.1, y: 0.75, w: 0.8, h: 0.1 });
const centre = rect('centre', { x: 0.2, y: 0.3, w: 0.4, h: 0.2 });
const backdrop = rect('bg', { x: 0, y: 0, w: 1, h: 1 });

describe('safeZoneIntrusionsAt', () => {
  it('returns the intruding layer with its box at that instant, and nothing for safe layers or the backdrop', () => {
    const tl = timeline([chapter('a', [scene('s', 2, [backdrop, centre, lowerThird])])]);
    const found = safeZoneIntrusionsAt(tl, 1, 'instagram-reels');
    expect(found.map((i) => i.layerId)).toEqual(['lower']);
    expect(found[0].box.y).toBeCloseTo(0.75, 6);
    expect(found[0].box.h).toBeCloseTo(0.1, 6);
  });

  it('is empty while the layer is not on screen', () => {
    const tl = timeline([chapter('a', [scene('s', 2, [{ ...lowerThird, startSec: 0.5, endSec: 1.5 }])])]);
    expect(safeZoneIntrusionsAt(tl, 0.2, 'tiktok')).toEqual([]);
    expect(safeZoneIntrusionsAt(tl, 1, 'tiktok').map((i) => i.layerId)).toEqual(['lower']);
  });

  it('follows the animation: a slide-in is reported only while it crosses the band', () => {
    const slide = rect('slide', { x: 0.2, y: 0.6, w: 0.4, h: 0.04 }, {
      enter: { kind: 'slide-up', durationSec: 1, easing: 'linear' },
    });
    const tl = timeline([chapter('a', [scene('s', 2, [slide])])]);
    expect(safeZoneIntrusionsAt(tl, 0.3, 'instagram-reels').map((i) => i.layerId)).toEqual(['slide']);
    expect(safeZoneIntrusionsAt(tl, 1.5, 'instagram-reels')).toEqual([]);
  });

  it('a 9:16 zone does not apply to a 16:9 video', () => {
    const tl = timeline([chapter('a', [scene('s', 1, [lowerThird])])], 'long');
    expect(safeZoneIntrusionsAt(tl, 0.5, 'tiktok')).toEqual([]);
  });

  it('agrees with safeZoneIssues on every frame of an issue span', () => {
    const tl = timeline([chapter('a', [scene('s', 2, [{ ...lowerThird, startSec: 0.5, endSec: 1.5 }])])]);
    const [issue] = safeZoneIssues(tl, ['tiktok']);
    expect(safeZoneIntrusionsAt(tl, issue.fromSec, 'tiktok')).toHaveLength(1);
    expect(safeZoneIntrusionsAt(tl, issue.fromSec - 1 / 30, 'tiktok')).toHaveLength(0);
  });
});
