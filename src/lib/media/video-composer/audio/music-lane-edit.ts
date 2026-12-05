/**
 * ADR-957 §3.19 — editing the ONE music lane as pure data: the lane shell proposes a change of a box
 * (`components/video-composer/lanes`, which keeps it inside `[0, duration]` and on the frame grid), and THIS module
 * decides what the clips become.
 *
 * 🔑 No overlap: a clip stays between its neighbours (`TimelineMusicClip` contract); a gap is silence.
 * 🔑 A head trim slips the source too (Premiere · Final Cut): dragging the start right hides the first seconds of the
 *   music instead of shifting it. A looping clip may extend its head past the source start — it wraps.
 * 🔑 Where a clip ends is asked of `placedClipSpan` — the SAME answer the mixer plays — never recomputed here.
 * 🔑 After an edit the clip's length is explicit (`durationSec`): «to the end of the video» stops being true once a
 *   person has placed it.
 *
 * @module lib/media/video-composer/audio/music-lane-edit
 */

import type { TimelineMusicClip } from '../timeline-types';
import { clampFadeSec } from './audio-settings';
import { musicClipLoops, placedClipSpan, type AudioPlacementInput } from './audio-mix-plan';

/** A proposed change of one box (structurally the lane shell's `LaneItemChange`). */
export interface MusicClipEdit {
  readonly startSec: number;
  readonly endSec: number;
  readonly edge: 'move' | 'start' | 'end';
}

export interface MusicLaneContext extends AudioPlacementInput {
  /** The shortest clip a person can leave on the lane (one frame of the video). */
  readonly minClipSec: number;
}

/** A clip as the lane draws it: where it sits on the video clock. */
export interface MusicLaneSpan {
  readonly id: string;
  readonly startSec: number;
  readonly endSec: number;
}

type Clips = readonly TimelineMusicClip[];

interface Room {
  readonly lo: number;
  readonly hi: number;
}

const clamp = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), max);

/** Where a clip sits on the video clock, or `null` when nothing of it can be heard (see `placedClipSpan`). */
export function musicLaneSpan(clip: TimelineMusicClip, ctx: AudioPlacementInput): MusicLaneSpan | null {
  const span = placedClipSpan(clip, musicClipLoops(clip), ctx);
  return span === null ? null : { id: clip.id, startSec: clip.startSec, endSec: clip.startSec + span.durationSec };
}

/** The spans of every audible clip, in time order — the lane's boxes. */
export function musicLaneSpans(clips: Clips, ctx: AudioPlacementInput): readonly MusicLaneSpan[] {
  return clips
    .map((clip) => musicLaneSpan(clip, ctx))
    .filter((span): span is MusicLaneSpan => span !== null)
    .sort((a, b) => a.startSec - b.startSec);
}

/** The free stretch a clip may occupy: from the end of the clip before it to the start of the clip after it. */
function roomOf(clips: Clips, id: string, ctx: AudioPlacementInput): Room {
  const others = musicLaneSpans(clips.filter((clip) => clip.id !== id), ctx);
  const self = clips.find((clip) => clip.id === id);
  const start = self?.startSec ?? 0;
  const before = others.filter((span) => span.startSec < start || (span.startSec === start && span.endSec <= start));
  const after = others.filter((span) => !before.includes(span));
  const lo = before.reduce((edge, span) => Math.max(edge, span.endSec), 0);
  const hi = after.reduce((edge, span) => Math.min(edge, span.startSec), ctx.durationSec);
  return { lo, hi };
}

/** Seconds of source left after `offsetSec` — unbounded for a looping clip. */
function sourceRoom(clip: TimelineMusicClip, offsetSec: number, ctx: AudioPlacementInput): number {
  return musicClipLoops(clip) ? Number.POSITIVE_INFINITY : ctx.sourceDurationSec(clip.assetId) - offsetSec;
}

function moved(clip: TimelineMusicClip, span: MusicLaneSpan, edit: MusicClipEdit, room: Room): TimelineMusicClip | null {
  const length = span.endSec - span.startSec;
  if (room.hi - room.lo < length) return null;
  const startSec = clamp(edit.startSec, room.lo, room.hi - length);
  return { ...clip, startSec, durationSec: length };
}

function headTrimmed(clip: TimelineMusicClip, span: MusicLaneSpan, edit: MusicClipEdit, ctx: MusicLaneContext, room: Room): TimelineMusicClip {
  const offset = clip.offsetSec ?? 0;
  // A non-looping clip cannot reveal music before the start of its source.
  const earliest = musicClipLoops(clip) ? room.lo : Math.max(room.lo, span.startSec - offset);
  const startSec = clamp(edit.startSec, earliest, span.endSec - ctx.minClipSec);
  const source = ctx.sourceDurationSec(clip.assetId);
  const slipped = offset + (startSec - span.startSec);
  const offsetSec = musicClipLoops(clip) && source > 0 ? ((slipped % source) + source) % source : Math.max(0, slipped);
  return { ...clip, startSec, offsetSec, durationSec: span.endSec - startSec };
}

function tailTrimmed(clip: TimelineMusicClip, span: MusicLaneSpan, edit: MusicClipEdit, ctx: MusicLaneContext, room: Room): TimelineMusicClip {
  const latest = Math.min(room.hi, span.startSec + sourceRoom(clip, clip.offsetSec ?? 0, ctx));
  const endSec = clamp(edit.endSec, span.startSec + ctx.minClipSec, latest);
  return { ...clip, durationSec: endSec - span.startSec };
}

function replaced(clips: Clips, next: TimelineMusicClip): Clips {
  return clips.map((clip) => (clip.id === next.id ? next : clip));
}

/**
 * The lane after a proposed change of clip `id`, kept between its neighbours and inside its source. Unknown or
 * inaudible clip, or a move that does not fit ⇒ the SAME array (nothing to re-render, nothing to re-mix).
 */
export function applyMusicClipEdit(clips: Clips, id: string, edit: MusicClipEdit, ctx: MusicLaneContext): Clips {
  const clip = clips.find((candidate) => candidate.id === id);
  const span = clip ? musicLaneSpan(clip, ctx) : null;
  if (!clip || !span) return clips;
  const room = roomOf(clips, id, ctx);
  if (edit.edge === 'move') {
    const next = moved(clip, span, edit, room);
    return next === null ? clips : replaced(clips, next);
  }
  return replaced(clips, edit.edge === 'start' ? headTrimmed(clip, span, edit, ctx, room) : tailTrimmed(clip, span, edit, ctx, room));
}

/** The first gap at or after `atSec` with room for at least `minClipSec`, or `null` when the lane is full. */
function firstGap(clips: Clips, atSec: number, ctx: MusicLaneContext): Room | null {
  const spans = musicLaneSpans(clips, ctx);
  let cursor = clamp(atSec, 0, ctx.durationSec);
  for (const span of spans) {
    if (span.endSec <= cursor) continue;
    if (span.startSec - cursor >= ctx.minClipSec) return { lo: cursor, hi: span.startSec };
    cursor = Math.max(cursor, span.endSec);
  }
  return ctx.durationSec - cursor >= ctx.minClipSec ? { lo: cursor, hi: ctx.durationSec } : null;
}

export interface NewMusicClip {
  /** Chosen by the caller: unique on the lane. */
  readonly id: string;
  readonly assetId: string;
  /** Where the person asked for it (normally the playhead). */
  readonly atSec: number;
}

/**
 * The lane with a new clip filling the first free gap at or after `atSec` (it loops by default, so a short source
 * still fills it). Mix defaults (level, fades, loop) stay absent ⇒ `AUDIO_MIX`. Lane full or id taken ⇒ `null`.
 */
export function addMusicClip(clips: Clips, clip: NewMusicClip, ctx: MusicLaneContext): Clips | null {
  if (clips.some((existing) => existing.id === clip.id)) return null;
  const gap = firstGap(clips, clip.atSec, ctx);
  if (gap === null) return null;
  return [...clips, { id: clip.id, assetId: clip.assetId, startSec: gap.lo, durationSec: gap.hi - gap.lo }];
}

export function removeMusicClip(clips: Clips, id: string): Clips {
  return clips.some((clip) => clip.id === id) ? clips.filter((clip) => clip.id !== id) : clips;
}

/** A clip's own fades, inside the panel's range (`clampFadeSec`). The mixer still keeps each fade within half the clip. */
export function setMusicClipFades(
  clips: Clips,
  id: string,
  fades: { readonly fadeInSec?: number; readonly fadeOutSec?: number },
): Clips {
  return clips.map((clip) => {
    if (clip.id !== id) return clip;
    return {
      ...clip,
      ...(fades.fadeInSec !== undefined ? { fadeInSec: clampFadeSec(fades.fadeInSec) } : {}),
      ...(fades.fadeOutSec !== undefined ? { fadeOutSec: clampFadeSec(fades.fadeOutSec) } : {}),
    };
  });
}

/** A clip's level, dB (≤ 0 — a clip never amplifies; loudness normalisation owns the overall level). */
export function setMusicClipGain(clips: Clips, id: string, gainDb: number): Clips {
  if (!Number.isFinite(gainDb)) return clips;
  return clips.map((clip) => (clip.id === id ? { ...clip, gainDb: Math.min(0, gainDb) } : clip));
}
