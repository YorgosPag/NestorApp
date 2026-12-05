/**
 * ADR-957 §3.19 — the music LANE as data: placed clips (Clipchamp · iMovie), each carrying its own level and fades,
 * the bus carrying the ducking. Ids are arbitrary on purpose: the registry will grow, nothing here assumes its size.
 */

import { AUDIO_MIX } from '@/config/media-constants';
import {
  collectTimelineAudioIds,
  collectTimelineMusicIds,
  dbToGain,
  gainAt,
  planAudioMix,
  type AudioMixPlanInput,
  type ScheduledAudioSource,
} from '../audio';
import type { TimelineAudio } from '../timeline-types';

const durations: Record<string, number> = { 'track-a': 30, 'track-b': 4, voice: 2 };
const sourceDurationSec = (id: string) => durations[id] ?? 0;
const plan = (audio: TimelineAudio, durationSec = 20) => planAudioMix({ audio, durationSec, sourceDurationSec });
const music = (sources: readonly ScheduledAudioSource[]) => sources.filter((source) => source.bus === 'music');
const spans = (sources: readonly ScheduledAudioSource[]) =>
  music(sources).map((s) => [s.assetId, s.whenSec, s.offsetSec, s.durationSec, s.loop]);

describe('music lane — stored as plain JSON', () => {
  it('survives a JSON round trip unchanged, and mixes the same afterwards (the recipe can carry it as is)', () => {
    const audio: TimelineAudio = {
      musicClips: [
        { id: 'm1', assetId: 'track-a', startSec: 0, durationSec: 8, offsetSec: 2.5, gainDb: -3, fadeInSec: 1, fadeOutSec: 0.5 },
        { id: 'm2', assetId: 'track-b', startSec: 10, loop: false },
      ],
      voice: [{ id: 'v1', assetId: 'voice', startSec: 3 }],
      ducking: 'gentle',
    };
    const copy: TimelineAudio = JSON.parse(JSON.stringify(audio));
    expect(copy).toEqual(audio);
    const input: Omit<AudioMixPlanInput, 'audio'> = { durationSec: 20, sourceDurationSec };
    expect(planAudioMix({ ...input, audio: copy })).toEqual(planAudioMix({ ...input, audio }));
  });
});

describe('music lane — placement', () => {
  it('plays each clip at its own place; a gap between clips is silence', () => {
    const sources = plan({
      musicClips: [
        { id: 'm1', assetId: 'track-a', startSec: 0, durationSec: 4 },
        { id: 'm2', assetId: 'track-a', startSec: 6, durationSec: 3 },
      ],
    }).sources;
    expect(spans(sources)).toEqual([
      ['track-a', 0, 0, 4, true],
      ['track-a', 6, 0, 3, true],
    ]);
    expect(music(sources).some((s) => s.whenSec <= 5 && 5 < s.whenSec + s.durationSec)).toBe(false);
  });

  it('a clip without a length runs to the end of the video, looping a shorter source (iMovie background music)', () => {
    expect(spans(plan({ musicClips: [{ id: 'm', assetId: 'track-b', startSec: 5 }] }).sources)).toEqual([
      ['track-b', 5, 0, 15, true],
    ]);
  });

  it('a non-looping clip stops where its source ends', () => {
    expect(spans(plan({ musicClips: [{ id: 'm', assetId: 'track-b', startSec: 5, loop: false }] }).sources)).toEqual([
      ['track-b', 5, 0, 4, false],
    ]);
  });

  it('carries a trimmed head into the source, also when it loops', () => {
    expect(spans(plan({ musicClips: [{ id: 'm', assetId: 'track-b', startSec: 0, offsetSec: 1, durationSec: 9 }] }).sources))
      .toEqual([['track-b', 0, 1, 9, true]]);
  });

  it('drops what cannot be heard: after the end, before 0, or a head that swallows the whole source', () => {
    const sources = plan({
      musicClips: [
        { id: 'late', assetId: 'track-a', startSec: 20 },
        { id: 'early', assetId: 'track-a', startSec: -1 },
        { id: 'empty', assetId: 'track-b', startSec: 0, offsetSec: 4 },
        { id: 'unknown', assetId: 'not-decoded', startSec: 0 },
      ],
    }).sources;
    expect(sources).toEqual([]);
  });
});

describe('music lane — gain lives on the clip, ducking on the bus', () => {
  it('two neighbouring clips keep their own fades at the shared boundary (no fight over one breakpoint)', () => {
    const [a, b] = music(plan({
      musicClips: [
        { id: 'a', assetId: 'track-a', startSec: 0, durationSec: 5, fadeOutSec: 0 },
        { id: 'b', assetId: 'track-a', startSec: 5, durationSec: 5, fadeInSec: 1, gainDb: -6 },
      ],
    }, 10).sources);
    const level = dbToGain(AUDIO_MIX.musicGainDb);
    expect(gainAt(a.envelope, 5)).toBeCloseTo(level);
    expect(gainAt(b.envelope, 5)).toBe(0);
    expect(gainAt(b.envelope, 6)).toBeCloseTo(dbToGain(-6));
  });

  it('fades never cross the middle of a short clip', () => {
    const [clip] = music(plan({ musicClips: [{ id: 'm', assetId: 'track-a', startSec: 2, durationSec: 2, fadeInSec: 3, fadeOutSec: 3 }] }).sources);
    expect(clip.envelope.map((p) => p.timeSec)).toEqual([2, 3, 3, 4]);
  });

  it('the bus ducks under the voice whatever clip plays; no music ⇒ no bus curve', () => {
    const voice = [{ id: 'v', assetId: 'voice', startSec: 6 }];
    const ducked = plan({ musicClips: [{ id: 'm', assetId: 'track-a', startSec: 4 }], voice, ducking: 'normal' });
    expect(gainAt(ducked.musicEnvelope, 7)).toBeCloseTo(dbToGain(AUDIO_MIX.duckLevelsDb.normal));
    const times = ducked.musicEnvelope.map((p) => p.timeSec);
    expect(times).toEqual([...times].sort((x, y) => x - y));
    expect(plan({ voice }).musicEnvelope).toEqual([]);
  });
});

describe('music lane — which tracks to load and to credit (Δ49)', () => {
  it('lists every track once, in lane order, music before voice', () => {
    const audio: TimelineAudio = {
      musicClips: [
        { id: '1', assetId: 'track-b', startSec: 0 },
        { id: '2', assetId: 'track-a', startSec: 5 },
        { id: '3', assetId: 'track-b', startSec: 9 },
      ],
      voice: [{ id: 'v', assetId: 'voice', startSec: 1 }],
    };
    expect(collectTimelineMusicIds(audio)).toEqual(['track-b', 'track-a']);
    expect(collectTimelineAudioIds(audio)).toEqual(['track-b', 'track-a', 'voice']);
    expect(collectTimelineMusicIds(undefined)).toEqual([]);
  });
});
