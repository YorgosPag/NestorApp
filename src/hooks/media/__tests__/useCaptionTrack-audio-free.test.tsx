/**
 * ADR-957 §3.19 — the caption track is PICTURE only: it never reads `timeline.audio`.
 *
 * Anchor for feeding `useCaptionTrack` the timeline WITHOUT sound (`picture`): the same timeline with and without
 * `audio` ⇒ the same cues, and the same `displayTimeline` (shown or hidden) except for the `audio` field itself. If the
 * track ever starts deriving something from the sound, this goes red — and `picture` would then be wrong.
 */

import { act, renderHook } from '@testing-library/react';

import {
  withTimelineAudio,
  type TimelineAudio,
  type TimelineTextLayer,
  type VideoTimeline,
} from '@/lib/media/video-composer';
import { chapter, scene, timeline } from '@/lib/media/video-composer/__tests__/timeline-fixtures';

import { useCaptionTrack } from '../useCaptionTrack';

function text(id: string, value: string, extra: Partial<TimelineTextLayer> = {}): TimelineTextLayer {
  return {
    id, kind: 'text', text: value, box: { x: 0.1, y: 0.4, w: 0.8, h: 0.2 }, fontSize: 0.03, fontWeight: 400,
    color: '#fff', align: 'center', verticalAlign: 'middle', ...extra,
  };
}

const PICTURE = timeline([
  chapter('a', [scene('s1', 4, [text('name', 'ΑΚΜΗ'), text('c1', 'Πρώτο', { role: 'caption' })])]),
  chapter('b', [scene('s2', 5, [text('c2', 'Δεύτερο', { role: 'caption', startSec: 1, endSec: 3 })])]),
]);

const MUSIC: TimelineAudio = { musicClips: [{ id: 'music-1', assetId: 'track', startSec: 0, durationSec: 9, offsetSec: 2 }] };
const LOUDER: TimelineAudio = {
  musicClips: [{ id: 'music-1', assetId: 'track', startSec: 1, durationSec: 6, offsetSec: 0, fadeInSec: 1 }],
};

/** The timeline minus its `audio` field — what is left must be identical with or without sound. */
function withoutAudioField(tl: VideoTimeline): Omit<VideoTimeline, 'audio'> {
  const { audio: _audio, ...rest } = tl;
  return rest;
}

function trackOf(tl: VideoTimeline) {
  return renderHook(({ input }) => useCaptionTrack(input, 'reel.mp4'), { initialProps: { input: tl } });
}

describe('useCaptionTrack never reads timeline.audio (§3.19: it may take `picture`)', () => {
  const withMusic = withTimelineAudio(PICTURE, MUSIC);
  const withOtherMusic = withTimelineAudio(PICTURE, LOUDER);

  it('the fixtures really differ only in audio', () => {
    expect(withMusic.audio).toBe(MUSIC);
    expect(withOtherMusic.audio).toBe(LOUDER);
    expect(PICTURE.audio).toBeUndefined();
  });

  it('same cues with no audio, with audio, and with different audio', () => {
    const silent = trackOf(PICTURE).result.current.cues;
    expect(silent).toHaveLength(2);
    expect(trackOf(withMusic).result.current.cues).toEqual(silent);
    expect(trackOf(withOtherMusic).result.current.cues).toEqual(silent);
  });

  it('same displayTimeline (captions shown) apart from the audio field', () => {
    const silent = trackOf(PICTURE).result.current.displayTimeline;
    expect(withoutAudioField(trackOf(withMusic).result.current.displayTimeline)).toEqual(silent);
    expect(withoutAudioField(trackOf(withOtherMusic).result.current.displayTimeline)).toEqual(silent);
  });

  it('same displayTimeline (captions hidden) apart from the audio field', () => {
    const hiddenOf = (tl: VideoTimeline) => {
      const { result } = trackOf(tl);
      act(() => result.current.setVisible(false));
      return result.current.displayTimeline;
    };
    const silent = hiddenOf(PICTURE);
    expect(silent).not.toBe(PICTURE);
    expect(withoutAudioField(hiddenOf(withMusic))).toEqual(silent);
    expect(withoutAudioField(hiddenOf(withOtherMusic))).toEqual(silent);
  });

  it('fed `picture`, the displayTimeline keeps its identity while only the sound changes', () => {
    const { result, rerender } = trackOf(PICTURE);
    const before = result.current.displayTimeline;
    rerender({ input: PICTURE });
    expect(result.current.displayTimeline).toBe(before);
  });
});
