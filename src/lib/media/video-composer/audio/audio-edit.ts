/**
 * ADR-957 §3.19 — the editor's sound as ONE pure reducer: `(audio, edit) → audio`.
 *
 * 🔑 Every change of the timeline's audio — lane drag, panel slider, add / remove / replace a track, ducking — is a
 *   `TimelineAudioEdit` (plain JSON) applied HERE. No scattered `setState`: an edit can be recorded, undone and replayed
 *   by the editor's ONE command history (dd) without rewriting anything, and the state (`TimelineAudio`) is the recipe
 *   itself, stored as is (Κ5).
 * 🔑 A no-op returns the SAME object (nothing to re-render, nothing to re-mix, nothing to record).
 * 🔑 Ids of new clips travel INSIDE the edit (`nextMusicClipId`), so replaying an edit gives the same clip.
 *
 * @module lib/media/video-composer/audio/audio-edit
 */

import { isFiniteNumber, isOneOf, isPlainRecord } from '@/lib/type-guards';
import type {
  TimelineAudio,
  TimelineAudioClip,
  TimelineDuckingLevel,
  TimelineMusicClip,
  VideoTimeline,
} from '../timeline-types';
import { AUDIO_DUCKING_LEVELS, AUDIO_FADE_RANGE_SEC, volumePercentToDb } from './audio-settings';
import {
  addMusicClip,
  applyMusicClipEdit,
  removeMusicClip,
  setMusicClipFades,
  setMusicClipGain,
  type MusicClipEdit,
  type MusicLaneContext,
} from './music-lane-edit';

export type TimelineAudioEdit =
  | { readonly kind: 'add-music'; readonly id: string; readonly assetId: string; readonly atSec: number }
  | { readonly kind: 'remove-music'; readonly id: string }
  | { readonly kind: 'place-music'; readonly id: string; readonly edit: MusicClipEdit }
  | { readonly kind: 'replace-track'; readonly id: string; readonly assetId: string }
  | { readonly kind: 'music-volume'; readonly id: string; readonly volumePercent: number }
  | { readonly kind: 'music-fades'; readonly id: string; readonly fadeInSec?: number; readonly fadeOutSec?: number }
  | { readonly kind: 'ducking'; readonly level: TimelineDuckingLevel };

/** A fresh editor: no music (Giorgio: NO default music), the engine's defaults for everything else. */
export const EMPTY_TIMELINE_AUDIO: TimelineAudio = {};

type Clips = readonly TimelineMusicClip[];

const CLIP_ID_PREFIX = 'music-';

/** The next free clip id of the lane (`music-1`, `music-2`, …) — deterministic, so a replayed edit is the same edit. */
export function nextMusicClipId(audio: TimelineAudio): string {
  const used = (audio.musicClips ?? [])
    .map((clip) => (clip.id.startsWith(CLIP_ID_PREFIX) ? Number(clip.id.slice(CLIP_ID_PREFIX.length)) : 0))
    .filter((n) => Number.isInteger(n));
  return `${CLIP_ID_PREFIX}${Math.max(0, ...used) + 1}`;
}

/** Another track under the same box: the head trim belonged to the old music, so it is dropped. */
function replaceTrack(clips: Clips, id: string, assetId: string): Clips {
  if (!clips.some((clip) => clip.id === id && clip.assetId !== assetId)) return clips;
  return clips.map((clip) => {
    if (clip.id !== id) return clip;
    const { offsetSec: _oldHead, ...rest } = clip;
    return { ...rest, assetId };
  });
}

function editClips(clips: Clips, edit: Exclude<TimelineAudioEdit, { kind: 'ducking' }>, ctx: MusicLaneContext): Clips {
  switch (edit.kind) {
    case 'add-music':
      return addMusicClip(clips, edit, ctx) ?? clips;
    case 'remove-music':
      return removeMusicClip(clips, edit.id);
    case 'place-music':
      return applyMusicClipEdit(clips, edit.id, edit.edit, ctx);
    case 'replace-track':
      return replaceTrack(clips, edit.id, edit.assetId);
    case 'music-volume':
      return setMusicClipGain(clips, edit.id, volumePercentToDb(edit.volumePercent));
    case 'music-fades':
      return setMusicClipFades(clips, edit.id, edit);
  }
}

/** Clips are plain JSON ⇒ equal text = equal clip. Keeps a same-value slider step from looking like a change. */
function unlessUnchanged(before: Clips, after: Clips): Clips {
  if (after === before || after.length !== before.length) return after;
  const same = after.every((clip, i) => clip === before[i] || JSON.stringify(clip) === JSON.stringify(before[i]));
  return same ? before : after;
}

/** THE reducer of the editor's audio. Unknown clip, a full lane, an unchanged value ⇒ the SAME object. */
export function applyAudioEdit(audio: TimelineAudio, edit: TimelineAudioEdit, ctx: MusicLaneContext): TimelineAudio {
  if (edit.kind === 'ducking') return audio.ducking === edit.level ? audio : { ...audio, ducking: edit.level };
  const before = audio.musicClips ?? [];
  const after = unlessUnchanged(before, editClips(before, edit, ctx));
  if (after === before) return audio;
  return { ...audio, musicClips: after };
}

/** Nothing audible on any bus ⇒ no audio in the recipe (a silent video, §3.19 (στ)). */
function isSilent(audio: TimelineAudio): boolean {
  return (audio.musicClips ?? []).length === 0 && (audio.voice ?? []).length === 0;
}

/** The timeline with the editor's audio — the SAME object feeds the player, the meter and the export. */
export function withTimelineAudio(timeline: VideoTimeline, audio: TimelineAudio): VideoTimeline {
  if (isSilent(audio)) {
    if (timeline.audio === undefined) return timeline;
    const { audio: _dropped, ...silent } = timeline;
    return silent;
  }
  return timeline.audio === audio ? timeline : { ...timeline, audio };
}

// ── Tolerant reader (Κ5: `TimelineAudio` travels inside the stored recipe) ───────────────────────────────────────────
// In the tolerance of `readLayerEdits`: unknown fields ignored, a bad optional value ⇒ absent (= the engine's default),
// an unreadable clip dropped, never a throw. The lane's GEOMETRY (no overlap, inside its source) needs the decoded
// durations, so it stays with the lane's owner (`music-lane-edit`); the reader only keeps the lane in time order.

const isNonNegative = (value: unknown): value is number => isFiniteNumber(value) && value >= 0;
const isFadeSec = (value: unknown): value is number =>
  isFiniteNumber(value) && value >= AUDIO_FADE_RANGE_SEC.min && value <= AUDIO_FADE_RANGE_SEC.max;

function readAudioClip(value: unknown): TimelineAudioClip | null {
  if (!isPlainRecord(value)) return null;
  const { id, assetId, startSec, offsetSec, durationSec, gainDb } = value;
  if (typeof id !== 'string' || id === '' || typeof assetId !== 'string' || assetId === '') return null;
  if (!isNonNegative(startSec)) return null;
  return {
    id,
    assetId,
    startSec,
    ...(isNonNegative(offsetSec) ? { offsetSec } : {}),
    ...(isFiniteNumber(durationSec) && durationSec > 0 ? { durationSec } : {}),
    ...(isFiniteNumber(gainDb) && gainDb <= 0 ? { gainDb } : {}),
  };
}

function readMusicClip(value: unknown): TimelineMusicClip | null {
  const clip = readAudioClip(value);
  if (!clip || !isPlainRecord(value)) return null;
  const { fadeInSec, fadeOutSec, loop } = value;
  return {
    ...clip,
    ...(isFadeSec(fadeInSec) ? { fadeInSec } : {}),
    ...(isFadeSec(fadeOutSec) ? { fadeOutSec } : {}),
    ...(typeof loop === 'boolean' ? { loop } : {}),
  };
}

/** Readable clips, first id wins, in time order (a stable sort keeps stored order on equal starts). */
function readClips<T extends TimelineAudioClip>(value: unknown, read: (v: unknown) => T | null): T[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const clips: T[] = [];
  for (const stored of value) {
    const clip = read(stored);
    if (clip && !seen.has(clip.id)) {
      seen.add(clip.id);
      clips.push(clip);
    }
  }
  return clips.sort((a, b) => a.startSec - b.startSec);
}

/** A stored `TimelineAudio` → a valid one. Not an object ⇒ `EMPTY_TIMELINE_AUDIO` (silence, never a default track). */
export function readTimelineAudio(value: unknown): TimelineAudio {
  if (!isPlainRecord(value)) return EMPTY_TIMELINE_AUDIO;
  const musicClips = readClips(value.musicClips, readMusicClip);
  const voice = readClips(value.voice, readAudioClip);
  return {
    ...(musicClips.length > 0 ? { musicClips } : {}),
    ...(voice.length > 0 ? { voice } : {}),
    ...(isOneOf(AUDIO_DUCKING_LEVELS, value.ducking) ? { ducking: value.ducking } : {}),
  };
}
