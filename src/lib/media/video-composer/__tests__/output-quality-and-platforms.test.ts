/**
 * ADR-957 §3.12 — bitrate ladder · platform limits · safe zones.
 *
 * The numbers asserted here are the OFFICIAL ones (YouTube upload table · Meta Ads Guide · TikTok In-Feed
 * template · Google Ads vertical safe zone). If a platform changes its page, this test is where the change
 * is made, together with `video-platform-specs.ts`.
 */

import { VIDEO_PLATFORM_SPECS } from '@/config/video-platform-specs';
import { outputBitrate, timelineCodecProbe } from '../output-bitrate';
import { platformConstraintIssues, timelineVideoFacts } from '../platform-constraints';
import { safeZoneCoveredBoxes, safeZoneIssues } from '../safe-zone-check';
import type { TimelineRectLayer } from '../timeline-types';
import { chapter, scene, timeline } from './timeline-fixtures';

function rect(id: string, box: TimelineRectLayer['box'], extra: Partial<TimelineRectLayer> = {}): TimelineRectLayer {
  return { id, kind: 'rect', fill: '#fff', box, ...extra };
}

describe('timelineCodecProbe — the ONE probe of export and preflight', () => {
  it('is the profile geometry plus the bitrate derived from it', () => {
    expect(timelineCodecProbe(timeline([chapter('a', [scene('s', 1, [])])]))).toEqual({
      width: 1080, height: 1920, frameRate: 30, bitrate: 8_000_000,
    });
    expect(timelineCodecProbe(timeline([chapter('a', [scene('s', 1, [])])], 'long'))).toEqual({
      width: 1920, height: 1080, frameRate: 30, bitrate: 8_000_000,
    });
  });
});

describe('outputBitrate — YouTube official SDR table', () => {
  it('1080p at 24–30 fps = 8 Mbps, for portrait and landscape alike', () => {
    expect(outputBitrate({ width: 1080, height: 1920, fps: 30 })).toBe(8_000_000);
    expect(outputBitrate({ width: 1920, height: 1080, fps: 30 })).toBe(8_000_000);
    expect(outputBitrate({ width: 1080, height: 1080, fps: 24 })).toBe(8_000_000);
  });

  it('1080p at 48–60 fps = 12 Mbps', () => {
    expect(outputBitrate({ width: 1080, height: 1920, fps: 48 })).toBe(12_000_000);
    expect(outputBitrate({ width: 1080, height: 1920, fps: 60 })).toBe(12_000_000);
  });

  it('2160p takes the upper bound of the published range; larger frames take the last row', () => {
    expect(outputBitrate({ width: 3840, height: 2160, fps: 30 })).toBe(45_000_000);
    expect(outputBitrate({ width: 3840, height: 2160, fps: 60 })).toBe(68_000_000);
    expect(outputBitrate({ width: 7680, height: 4320, fps: 30 })).toBe(45_000_000);
  });
});

describe('safe zones — official geometry', () => {
  it('Meta: 14% top · 35% bottom · 6% each side', () => {
    expect(VIDEO_PLATFORM_SPECS['instagram-reels'].safeZone.margins).toEqual({ top: 0.14, bottom: 0.35, left: 0.06, right: 0.06 });
  });

  it('TikTok: the safe area is NOT a rectangle — the action-button column is covered too', () => {
    const boxes = safeZoneCoveredBoxes(VIDEO_PLATFORM_SPECS.tiktok.safeZone);
    expect(boxes).toHaveLength(5);
    expect(boxes[4]).toEqual({ x: 520 / 720, y: 560 / 1280, w: 120 / 720, h: 720 / 1280 });
  });
});

describe('safeZoneIssues', () => {
  const centre = rect('centre', { x: 0.2, y: 0.3, w: 0.4, h: 0.2 });
  const lowerThird = rect('lower', { x: 0.1, y: 0.75, w: 0.8, h: 0.1 });
  const backdrop = rect('bg', { x: 0, y: 0, w: 1, h: 1 });

  it('a layer inside every zone, and a full-frame backdrop, are never reported', () => {
    const tl = timeline([chapter('a', [scene('s', 2, [backdrop, centre])])]);
    expect(safeZoneIssues(tl, ['instagram-reels', 'tiktok', 'youtube-shorts'])).toEqual([]);
  });

  it('a lower third under the caption area is reported once per platform, for its whole visible span', () => {
    const tl = timeline([chapter('a', [scene('s', 2, [{ ...lowerThird, startSec: 0.5, endSec: 1.5 }])])]);
    const issues = safeZoneIssues(tl, ['instagram-reels', 'tiktok']);
    expect(issues.map((i) => i.platform).sort()).toEqual(['instagram-reels', 'tiktok']);
    for (const issue of issues) {
      expect(issue.layerId).toBe('lower');
      expect(issue.fromSec).toBeCloseTo(0.5, 5);
      expect(issue.toSec).toBeCloseTo(1.5 + 1 / 30, 5);
    }
  });

  it('only TikTok reports a layer in its button column that Meta allows', () => {
    const rightMid = rect('right', { x: 0.75, y: 0.5, w: 0.15, h: 0.1 });
    const tl = timeline([chapter('a', [scene('s', 1, [rightMid])])]);
    expect(safeZoneIssues(tl, ['instagram-reels', 'tiktok']).map((i) => i.platform)).toEqual(['tiktok']);
  });

  it('a slide-in that crosses a zone only while moving is reported only for that span', () => {
    const atEdge = rect('slide', { x: 0.2, y: 0.6, w: 0.4, h: 0.04 }, {
      enter: { kind: 'slide-up', durationSec: 1, easing: 'linear' },
    });
    // Rest: bottom edge 0.64, clear of Meta's band (0.65). Moving: 0.64 + (1 − t)·0.06 crosses it until t ≈ 0.83.
    // Frame 0 has opacity 0 (invisible) ⇒ the span starts at the first visible frame.
    const issues = safeZoneIssues(timeline([chapter('a', [scene('s', 3, [atEdge])])]), ['instagram-reels']);
    expect(issues).toHaveLength(1);
    expect(issues[0].fromSec).toBeCloseTo(1 / 30, 5);
    expect(issues[0].toSec).toBeGreaterThan(0.8);
    expect(issues[0].toSec).toBeLessThanOrEqual(0.9);
  });

  it('9:16 zones do not apply to a 16:9 video', () => {
    const tl = timeline([chapter('a', [scene('s', 1, [lowerThird])])], 'long');
    expect(safeZoneIssues(tl, ['instagram-reels', 'tiktok', 'youtube-shorts'])).toEqual([]);
  });
});

describe('platformConstraintIssues', () => {
  it('a 120 s reel is too long for Facebook Reels (90 s) but fine for Instagram (15 min)', () => {
    const facts = timelineVideoFacts(timeline([chapter('a', [scene('s', 120)])]));
    const issues = platformConstraintIssues(facts, ['facebook-reels', 'instagram-reels']);
    expect(issues).toEqual([{ platform: 'facebook-reels', code: 'too-long', actual: 120, limit: 90 }]);
  });

  it('under 3 s is too short for Meta, and VP9 is not accepted by Instagram', () => {
    const facts = timelineVideoFacts(timeline([chapter('a', [scene('s', 2)])]), 'vp9');
    const codes = platformConstraintIssues(facts, ['instagram-reels']).map((i) => i.code);
    expect(codes).toEqual(['too-short', 'codec-not-accepted']);
  });

  it('the size estimate uses the derived 8 Mbps — 10 min at 1080p30 exceeds Instagram\'s 300 MB', () => {
    const facts = timelineVideoFacts(timeline([chapter('a', [scene('s', 600)])]));
    expect(facts.bitrate).toBe(8_000_000);
    expect(platformConstraintIssues(facts, ['instagram-reels']).map((i) => i.code)).toEqual(['too-large']);
  });
});
