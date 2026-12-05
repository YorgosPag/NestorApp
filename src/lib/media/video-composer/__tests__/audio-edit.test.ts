/**
 * ADR-957 §3.19 — the editor's audio as ONE pure reducer: every change is a plain-JSON edit, a no-op returns the SAME
 * object (nothing for the command history to record), and replaying the same edits gives the same recipe.
 */

import {
  applyAudioEdit,
  EMPTY_TIMELINE_AUDIO,
  nextMusicClipId,
  withTimelineAudio,
  type MusicLaneContext,
  type TimelineAudioEdit,
} from '../audio';
import type { TimelineAudio } from '../timeline-types';
import { chapter, scene, timeline } from './timeline-fixtures';

const durations: Record<string, number> = { long: 60, short: 4 };
const ctx: MusicLaneContext = { durationSec: 20, sourceDurationSec: (id) => durations[id] ?? 0, minClipSec: 0.5 };
const run = (edits: readonly TimelineAudioEdit[], from: TimelineAudio = EMPTY_TIMELINE_AUDIO) =>
  edits.reduce((audio, edit) => applyAudioEdit(audio, edit, ctx), from);

const one: TimelineAudio = { musicClips: [{ id: 'music-1', assetId: 'long', startSec: 0, durationSec: 5, offsetSec: 7 }] };

describe('applyAudioEdit', () => {
  it('adds, places, levels, fades and ducks — and the result is the recipe, plain JSON', () => {
    const audio = run([
      { kind: 'add-music', id: 'music-1', assetId: 'long', atSec: 2 },
      { kind: 'place-music', id: 'music-1', edit: { startSec: 2, endSec: 10, edge: 'end' } },
      { kind: 'music-volume', id: 'music-1', volumePercent: 50 },
      { kind: 'music-fades', id: 'music-1', fadeInSec: 1 },
      { kind: 'ducking', level: 'strong' },
    ]);
    const [clip] = audio.musicClips ?? [];
    expect(clip).toMatchObject({ id: 'music-1', assetId: 'long', startSec: 2, durationSec: 8, fadeInSec: 1 });
    expect(clip.gainDb).toBeCloseTo(-6.02, 2);
    expect(audio.ducking).toBe('strong');
    expect(JSON.parse(JSON.stringify(audio))).toEqual(audio);
  });

  it('a no-op returns the SAME object: unknown clip, same value, same ducking, a full lane', () => {
    expect(applyAudioEdit(one, { kind: 'remove-music', id: 'nope' }, ctx)).toBe(one);
    expect(applyAudioEdit(one, { kind: 'music-volume', id: 'music-1', volumePercent: 100 }, ctx)).not.toBe(one);
    const leveled = applyAudioEdit(one, { kind: 'music-volume', id: 'music-1', volumePercent: 50 }, ctx);
    expect(applyAudioEdit(leveled, { kind: 'music-volume', id: 'music-1', volumePercent: 50 }, ctx)).toBe(leveled);
    const ducked = applyAudioEdit(one, { kind: 'ducking', level: 'gentle' }, ctx);
    expect(applyAudioEdit(ducked, { kind: 'ducking', level: 'gentle' }, ctx)).toBe(ducked);
    const full: TimelineAudio = { musicClips: [{ id: 'music-1', assetId: 'long', startSec: 0 }] };
    expect(applyAudioEdit(full, { kind: 'add-music', id: 'music-2', assetId: 'long', atSec: 3 }, ctx)).toBe(full);
    expect(applyAudioEdit(one, { kind: 'replace-track', id: 'music-1', assetId: 'long' }, ctx)).toBe(one);
  });

  it('replacing the track keeps the box but drops the old head trim (it belonged to the old music)', () => {
    const [clip] = applyAudioEdit(one, { kind: 'replace-track', id: 'music-1', assetId: 'short' }, ctx).musicClips ?? [];
    expect(clip).toEqual({ id: 'music-1', assetId: 'short', startSec: 0, durationSec: 5 });
  });

  it('replaying the same edits gives the same recipe (the command history can rebuild it)', () => {
    const edits: TimelineAudioEdit[] = [
      { kind: 'add-music', id: 'music-1', assetId: 'short', atSec: 0 },
      { kind: 'place-music', id: 'music-1', edit: { startSec: 3, endSec: 8, edge: 'start' } },
      { kind: 'remove-music', id: 'music-1' },
      { kind: 'add-music', id: 'music-2', assetId: 'long', atSec: 1 },
    ];
    expect(run(edits)).toEqual(run(edits));
    expect(run(edits).musicClips?.map((clip) => clip.id)).toEqual(['music-2']);
  });
});

describe('nextMusicClipId', () => {
  it('is the next number of the lane, whatever was removed in between', () => {
    expect(nextMusicClipId(EMPTY_TIMELINE_AUDIO)).toBe('music-1');
    const lane: TimelineAudio = {
      musicClips: [
        { id: 'music-3', assetId: 'long', startSec: 0 },
        { id: 'custom', assetId: 'long', startSec: 9 },
      ],
    };
    expect(nextMusicClipId(lane)).toBe('music-4');
  });
});

describe('withTimelineAudio', () => {
  const base = timeline([chapter('c', [scene('s', 2)])]);

  it('no clip on any bus ⇒ no audio in the recipe; an existing one is removed', () => {
    expect(withTimelineAudio(base, EMPTY_TIMELINE_AUDIO)).toBe(base);
    expect(withTimelineAudio(base, { ducking: 'strong' })).toBe(base);
    const withMusic = withTimelineAudio(base, one);
    expect(withMusic.audio).toBe(one);
    expect(withTimelineAudio(withMusic, one)).toBe(withMusic);
    expect(withTimelineAudio(withMusic, EMPTY_TIMELINE_AUDIO)).not.toHaveProperty('audio');
  });

  it('a voice alone is audible: no music clip does NOT make the video silent', () => {
    const voiceOnly = { voice: [{ id: 'v1', assetId: 'voice', startSec: 0 }] };
    expect(withTimelineAudio(base, voiceOnly).audio).toBe(voiceOnly);
  });
});
