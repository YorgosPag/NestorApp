/**
 * ADR-957 §3.19 — editing the music lane: neighbours bound every edit (no overlap), a head trim slips the source,
 * the source bounds a non-looping clip, and the mixer hears exactly what the lane shows (`clipId`).
 */

import {
  addMusicClip,
  applyMusicClipEdit,
  musicLaneSpans,
  planAudioMix,
  removeMusicClip,
  setMusicClipFades,
  setMusicClipGain,
  type MusicLaneContext,
} from '../audio';
import type { TimelineMusicClip } from '../timeline-types';

const durations: Record<string, number> = { long: 60, short: 4 };
const ctx: MusicLaneContext = { durationSec: 20, sourceDurationSec: (id) => durations[id] ?? 0, minClipSec: 0.5 };

const lane: readonly TimelineMusicClip[] = [
  { id: 'a', assetId: 'long', startSec: 0, durationSec: 5 },
  { id: 'b', assetId: 'long', startSec: 8, durationSec: 4, offsetSec: 10 },
  { id: 'c', assetId: 'short', startSec: 15, loop: false },
];

const spanOf = (clips: readonly TimelineMusicClip[], id: string) =>
  musicLaneSpans(clips, ctx).find((span) => span.id === id);
const clipOf = (clips: readonly TimelineMusicClip[], id: string) => clips.find((clip) => clip.id === id);

describe('musicLaneSpans', () => {
  it('places each clip where the mixer plays it — in time order, with the source bounding a non-looping one', () => {
    expect(musicLaneSpans([...lane].reverse(), ctx)).toEqual([
      { id: 'a', startSec: 0, endSec: 5 },
      { id: 'b', startSec: 8, endSec: 12 },
      { id: 'c', startSec: 15, endSec: 19 },
    ]);
  });

  it('the mix plan names each source by its clip (what the lane shows is what is heard)', () => {
    const sources = planAudioMix({ audio: { musicClips: lane }, ...ctx }).sources;
    expect(sources.map((source) => [source.clipId, source.whenSec, source.durationSec])).toEqual([
      ['a', 0, 5],
      ['b', 8, 4],
      ['c', 15, 4],
    ]);
  });
});

describe('applyMusicClipEdit — move', () => {
  it('moves inside the gap, and stops at a neighbour instead of overlapping it', () => {
    expect(spanOf(applyMusicClipEdit(lane, 'b', { startSec: 9, endSec: 13, edge: 'move' }, ctx), 'b'))
      .toEqual({ id: 'b', startSec: 9, endSec: 13 });
    expect(spanOf(applyMusicClipEdit(lane, 'b', { startSec: 13, endSec: 17, edge: 'move' }, ctx), 'b'))
      .toEqual({ id: 'b', startSec: 11, endSec: 15 });
    expect(spanOf(applyMusicClipEdit(lane, 'b', { startSec: 2, endSec: 6, edge: 'move' }, ctx), 'b'))
      .toEqual({ id: 'b', startSec: 5, endSec: 9 });
  });

  it('a clip «to the end of the video» gets an explicit length once a person places it', () => {
    const open: readonly TimelineMusicClip[] = [{ id: 'm', assetId: 'long', startSec: 10 }];
    expect(clipOf(applyMusicClipEdit(open, 'm', { startSec: 4, endSec: 14, edge: 'move' }, ctx), 'm'))
      .toEqual({ id: 'm', assetId: 'long', startSec: 4, durationSec: 10 });
  });

  it('a move that cannot fit, or an unknown clip ⇒ the SAME array (nothing to re-render)', () => {
    const tight: readonly TimelineMusicClip[] = [
      { id: 'x', assetId: 'long', startSec: 0, durationSec: 3 },
      { id: 'y', assetId: 'long', startSec: 3, durationSec: 10 },
      { id: 'z', assetId: 'long', startSec: 13, durationSec: 7 },
    ];
    expect(applyMusicClipEdit(tight, 'x', { startSec: 1, endSec: 4, edge: 'move' }, ctx)).toEqual(tight);
    expect(applyMusicClipEdit(lane, 'nope', { startSec: 1, endSec: 2, edge: 'move' }, ctx)).toBe(lane);
  });
});

describe('applyMusicClipEdit — trims', () => {
  it('a head trim slips the source: the music under the box stays where it was', () => {
    const next = applyMusicClipEdit(lane, 'b', { startSec: 9.5, endSec: 12, edge: 'start' }, ctx);
    expect(clipOf(next, 'b')).toMatchObject({ startSec: 9.5, offsetSec: 11.5, durationSec: 2.5 });
  });

  it('a non-looping head cannot reveal music before its source starts; a looping one wraps', () => {
    const solo: readonly TimelineMusicClip[] = [{ id: 's', assetId: 'short', startSec: 6, offsetSec: 1, durationSec: 2, loop: false }];
    expect(clipOf(applyMusicClipEdit(solo, 's', { startSec: 2, endSec: 8, edge: 'start' }, ctx), 's'))
      .toMatchObject({ startSec: 5, offsetSec: 0, durationSec: 3 });
    const looping = solo.map((clip) => ({ ...clip, loop: true }));
    expect(clipOf(applyMusicClipEdit(looping, 's', { startSec: 3, endSec: 8, edge: 'start' }, ctx), 's'))
      .toMatchObject({ startSec: 3, offsetSec: 2, durationSec: 5 });
  });

  it('a head trim stops at the clip before and keeps at least the minimum length', () => {
    expect(spanOf(applyMusicClipEdit(lane, 'b', { startSec: 1, endSec: 12, edge: 'start' }, ctx), 'b'))
      .toEqual({ id: 'b', startSec: 5, endSec: 12 });
    expect(spanOf(applyMusicClipEdit(lane, 'b', { startSec: 12, endSec: 12, edge: 'start' }, ctx), 'b'))
      .toEqual({ id: 'b', startSec: 11.5, endSec: 12 });
  });

  it('a tail trim stops at the next clip, and a non-looping clip at the end of its source', () => {
    expect(spanOf(applyMusicClipEdit(lane, 'b', { startSec: 8, endSec: 18, edge: 'end' }, ctx), 'b'))
      .toEqual({ id: 'b', startSec: 8, endSec: 15 });
    const pastSource = applyMusicClipEdit(lane, 'c', { startSec: 15, endSec: 20, edge: 'end' }, ctx);
    expect(spanOf(pastSource, 'c')).toEqual({ id: 'c', startSec: 15, endSec: 19 });
    // The STORED length, not only the mixed one: the recipe never claims seconds the source does not have.
    expect(clipOf(pastSource, 'c')?.durationSec).toBe(4);
  });
});

describe('add · remove · fades · level', () => {
  it('a new clip fills the first gap at or after the playhead; a full lane refuses', () => {
    const added = addMusicClip(lane, { id: 'n', assetId: 'short', atSec: 6 }, ctx);
    expect(clipOf(added ?? [], 'n')).toEqual({ id: 'n', assetId: 'short', startSec: 6, durationSec: 2 });
    const late = spanOf(addMusicClip(lane, { id: 'n', assetId: 'long', atSec: 12.2 }, ctx) ?? [], 'n');
    expect(late?.startSec).toBe(12.2);
    expect(late?.endSec).toBeCloseTo(15, 9);
    const full: readonly TimelineMusicClip[] = [{ id: 'f', assetId: 'long', startSec: 0 }];
    expect(addMusicClip(full, { id: 'n', assetId: 'long', atSec: 3 }, ctx)).toBeNull();
    expect(addMusicClip(lane, { id: 'a', assetId: 'long', atSec: 6 }, ctx)).toBeNull();
  });

  it('removes one clip; an unknown id leaves the SAME array', () => {
    expect(removeMusicClip(lane, 'b').map((clip) => clip.id)).toEqual(['a', 'c']);
    expect(removeMusicClip(lane, 'nope')).toBe(lane);
  });

  it('fades stay in the panel range (0–3″); a clip never amplifies', () => {
    expect(clipOf(setMusicClipFades(lane, 'a', { fadeInSec: 9, fadeOutSec: -1 }), 'a'))
      .toMatchObject({ fadeInSec: 3, fadeOutSec: 0 });
    expect(clipOf(setMusicClipFades(lane, 'a', { fadeOutSec: 1 }), 'a')?.fadeInSec).toBeUndefined();
    expect(clipOf(setMusicClipGain(lane, 'a', 4), 'a')?.gainDb).toBe(0);
    expect(clipOf(setMusicClipGain(lane, 'a', -6), 'a')?.gainDb).toBe(-6);
    expect(setMusicClipGain(lane, 'a', Number.NaN)).toBe(lane);
  });
});
