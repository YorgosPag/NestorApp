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

import type { TimelineAudio, TimelineDuckingLevel, TimelineMusicClip, VideoTimeline } from '../timeline-types';
import { volumePercentToDb } from './audio-settings';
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
