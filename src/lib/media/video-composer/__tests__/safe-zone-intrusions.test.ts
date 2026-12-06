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

describe('turned layers (ADR-957 §3.30 Κ4)', () => {
  // Reel 720 × 1280. TikTok's extra covered area starts at (520, 560) px.
  const diamond = (rotation: number): TimelineRectLayer => {
    // A square on screen whose 45° turn is a diamond centred at (470, 510) px with half-diagonal 60 px.
    const side = 120 / Math.SQRT2;
    return rect('diamond', { x: (470 - side / 2) / 720, y: (510 - side / 2) / 1280, w: side / 720, h: side / 1280 }, { rotation });
  };

  it('is tested by its turned outline: its bounding box reaches into the zone, the diamond itself does not', () => {
    const tl = timeline([chapter('a', [scene('s', 2, [diamond(45)])])]);
    expect(safeZoneIntrusionsAt(tl, 1, 'tiktok')).toEqual([]);
    expect(safeZoneIssues(tl, ['tiktok'])).toEqual([]);
  });

  it('a turned layer that does cross a zone is reported, with the bounding box of its outline', () => {
    const tl = timeline([chapter('a', [scene('s', 2, [rect('bar', { x: 0.2, y: 0.6, w: 0.6, h: 0.05 }, { rotation: 20 })])])]);
    const [found] = safeZoneIntrusionsAt(tl, 1, 'tiktok');
    expect(found.layerId).toBe('bar');
    expect(found.box.h).toBeGreaterThan(0.05);
  });

  it('Ε3: a zoomed full-bleed photo tilted 5° still holds the 4 frame corners ⇒ backdrop; tilted 30° it bares them ⇒ reported', () => {
    const zoomed = { x: -0.1, y: -0.1, w: 1.2, h: 1.2 };
    const at = (rotation: number) =>
      safeZoneIntrusionsAt(timeline([chapter('a', [scene('s', 2, [rect('bg', zoomed, { rotation })])])]), 1, 'tiktok');
    expect(at(5)).toEqual([]);
    expect(at(30).map((i) => i.layerId)).toEqual(['bg']);
  });

  it('a full-bleed plate turned 180° covers the frame exactly ⇒ still a backdrop (corners ON the outline count)', () => {
    const tl = timeline([chapter('a', [scene('s', 2, [{ ...backdrop, rotation: 180 }])])]);
    expect(safeZoneIntrusionsAt(tl, 1, 'tiktok')).toEqual([]);
  });
});
