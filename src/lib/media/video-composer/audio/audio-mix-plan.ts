/**
 * ADR-957 §3.19 — the mix as PURE data: what plays where, each clip's own gain curve, and the curve of the music bus.
 *
 * Planning is separated from playing (`render-audio-mix.ts`) so that «when does the music duck, and by how much»
 * is answered by plain arithmetic that a test can read, not by Web Audio nodes it cannot.
 *
 * Gain lives where a mixing desk puts it: the CLIP carries its level and its fades (they belong to the piece of
 * music, and move with it), the BUS carries the ducking (it belongs to the voice, whatever music plays under it).
 * Two neighbouring clips therefore never fight over one breakpoint on a shared curve.
 *
 * Ducking is SCHEDULED from the voice clips' own windows, never detected from the signal: the timeline already
 * knows when someone speaks, and a schedule is deterministic (Μ4) where a side-chain detector is not.
 *
 * @module lib/media/video-composer/audio/audio-mix-plan
 */

import { AUDIO_MIX } from '@/config/media-constants';
import type { TimelineAudio, TimelineAudioClip, TimelineDuckingLevel, TimelineMusicClip } from '../timeline-types';

/** A point of a gain curve; the curve is linear in GAIN between consecutive points. */
export interface GainPoint {
  readonly timeSec: number;
  readonly gain: number;
}

export interface ScheduledAudioSource {
  readonly bus: 'music' | 'voice';
  /** The `TimelineAudioClip.id` this source plays — how the lane finds «what is heard» for one of its boxes. */
  readonly clipId: string;
  readonly assetId: string;
  readonly whenSec: number;
  readonly offsetSec: number;
  readonly durationSec: number;
  readonly loop: boolean;
  /** The clip's own linear gain on the VIDEO clock (level × fades); the bus curve is applied on top. */
  readonly envelope: readonly GainPoint[];
}

export interface AudioMixPlan {
  readonly durationSec: number;
  readonly sources: readonly ScheduledAudioSource[];
  /** The music BUS: ducking under the voice, sampled at every breakpoint. Empty ⇒ no music, or no ducking. */
  readonly musicEnvelope: readonly GainPoint[];
}

export interface AudioMixPlanInput {
  readonly audio: TimelineAudio;
  readonly durationSec: number;
  /** Length in seconds of a decoded asset. */
  readonly sourceDurationSec: (assetId: string) => number;
}

interface Interval {
  readonly start: number;
  readonly end: number;
}

/** Where a clip actually plays (see `placedClipSpan`). */
export interface PlacedSpan {
  readonly offsetSec: number;
  readonly durationSec: number;
}

/** The input every placement question needs: the video's length and each source's length. */
export type AudioPlacementInput = Pick<AudioMixPlanInput, 'durationSec' | 'sourceDurationSec'>;

/** Does a music clip repeat its source? Absent ⇒ true — the ONE place this default lives. */
export function musicClipLoops(clip: Pick<TimelineMusicClip, 'loop'>): boolean {
  return clip.loop ?? true;
}

export function dbToGain(db: number): number {
  return 10 ** (db / 20);
}

/**
 * Where a clip actually plays: inside the video, and — unless it loops — inside its source. `null` ⇒ nothing
 * audible (starts before 0 or after the end, or the trimmed head swallows the whole source).
 * 🔑 The ONE answer to «where does this clip end»: the mixer and the music lane both ask it.
 */
export function placedClipSpan(clip: TimelineAudioClip, loop: boolean, input: AudioPlacementInput): PlacedSpan | null {
  const offsetSec = Math.max(0, clip.offsetSec ?? 0);
  const available = input.sourceDurationSec(clip.assetId) - offsetSec;
  const room = input.durationSec - clip.startSec;
  const limit = loop ? room : Math.min(room, available);
  const durationSec = Math.min(clip.durationSec ?? limit, limit);
  if (clip.startSec < 0 || !(available > 0) || !(durationSec > 0)) return null;
  return { offsetSec, durationSec };
}

function voiceSource(clip: TimelineAudioClip, input: AudioMixPlanInput): ScheduledAudioSource | null {
  const span = placedClipSpan(clip, false, input);
  if (span === null) return null;
  const envelope = [{ timeSec: clip.startSec, gain: dbToGain(clip.gainDb ?? 0) }];
  return { bus: 'voice', clipId: clip.id, assetId: clip.assetId, whenSec: clip.startSec, ...span, loop: false, envelope };
}

/** The fades a music clip is HEARD with, seconds. */
export interface EffectiveFades {
  readonly fadeInSec: number;
  readonly fadeOutSec: number;
}

/**
 * The fades a placed music clip is heard with: its own (absent ⇒ `AUDIO_MIX` defaults), never crossing the middle of
 * the clip. 🔑 The ONE answer: the mixer's envelope and the lane's fade handles both ask it.
 */
export function effectiveFadesSec(
  clip: Pick<TimelineMusicClip, 'fadeInSec' | 'fadeOutSec'>,
  durationSec: number,
): EffectiveFades {
  const half = Math.max(0, durationSec / 2);
  return {
    fadeInSec: Math.min(clip.fadeInSec ?? AUDIO_MIX.musicFadeInSec, half),
    fadeOutSec: Math.min(clip.fadeOutSec ?? AUDIO_MIX.musicFadeOutSec, half),
  };
}

/** Level × fade-in × fade-out of ONE music clip, on the video clock. Fades never cross the middle of the clip. */
function clipEnvelope(clip: TimelineMusicClip, durationSec: number): GainPoint[] {
  const level = dbToGain(clip.gainDb ?? AUDIO_MIX.musicGainDb);
  const { fadeInSec: fadeIn, fadeOutSec: fadeOut } = effectiveFadesSec(clip, durationSec);
  const start = clip.startSec;
  const end = start + durationSec;
  return [
    { timeSec: start, gain: fadeIn > 0 ? 0 : level },
    { timeSec: start + fadeIn, gain: level },
    { timeSec: end - fadeOut, gain: level },
    { timeSec: end, gain: fadeOut > 0 ? 0 : level },
  ];
}

function musicSource(clip: TimelineMusicClip, input: AudioMixPlanInput): ScheduledAudioSource | null {
  const loop = musicClipLoops(clip);
  const span = placedClipSpan(clip, loop, input);
  if (span === null) return null;
  const envelope = clipEnvelope(clip, span.durationSec);
  return { bus: 'music', clipId: clip.id, assetId: clip.assetId, whenSec: clip.startSec, ...span, loop, envelope };
}

/** Voice windows, merged when the pause between them is shorter than `duckMaxPauseSec` (Audacity «maximum pause»). */
export function duckIntervals(voice: readonly ScheduledAudioSource[]): readonly Interval[] {
  const sorted = [...voice].sort((a, b) => a.whenSec - b.whenSec);
  const merged: Interval[] = [];
  for (const source of sorted) {
    const interval = { start: source.whenSec, end: source.whenSec + source.durationSec };
    const last = merged[merged.length - 1];
    if (last && interval.start - last.end < AUDIO_MIX.duckMaxPauseSec) {
      merged[merged.length - 1] = { start: last.start, end: Math.max(last.end, interval.end) };
    } else {
      merged.push(interval);
    }
  }
  return merged;
}

/** Linear interpolation on a sorted curve; flat outside it. */
export function gainAt(curve: readonly GainPoint[], timeSec: number): number {
  if (curve.length === 0) return 1;
  if (timeSec <= curve[0].timeSec) return curve[0].gain;
  for (let i = 1; i < curve.length; i++) {
    const b = curve[i];
    if (timeSec <= b.timeSec) {
      const a = curve[i - 1];
      const span = b.timeSec - a.timeSec;
      return span > 0 ? a.gain + ((b.gain - a.gain) * (timeSec - a.timeSec)) / span : b.gain;
    }
  }
  return curve[curve.length - 1].gain;
}

/** The duck depth of the chosen level, dB; `off` ⇒ `null` (no ducking at all). Absent ⇒ `AUDIO_MIX.duckDb`. */
export function duckDepthDb(level: TimelineDuckingLevel | undefined): number | null {
  if (level === undefined) return AUDIO_MIX.duckDb;
  return level === 'off' ? null : AUDIO_MIX.duckLevelsDb[level];
}

function duckCurve(intervals: readonly Interval[], level: TimelineDuckingLevel | undefined): GainPoint[] {
  const depthDb = duckDepthDb(level);
  if (depthDb === null) return [];
  const ducked = dbToGain(depthDb);
  return intervals.flatMap(({ start, end }) => [
    { timeSec: Math.max(0, start - AUDIO_MIX.duckFadeDownSec), gain: 1 },
    { timeSec: start, gain: ducked },
    { timeSec: end, gain: ducked },
    { timeSec: end + AUDIO_MIX.duckFadeUpSec, gain: 1 },
  ]);
}

/** The bus curve, sampled at its own breakpoints inside the video, in time order (Web Audio ramps forward only). */
function busEnvelope(
  voice: readonly ScheduledAudioSource[],
  durationSec: number,
  ducking: TimelineDuckingLevel | undefined,
): GainPoint[] {
  const ducks = duckCurve(duckIntervals(voice), ducking);
  const times = [...new Set(ducks.map((p) => p.timeSec))]
    .filter((t) => t >= 0 && t <= durationSec)
    .sort((a, b) => a - b);
  return times.map((timeSec) => ({ timeSec, gain: gainAt(ducks, timeSec) }));
}

const isScheduled = (source: ScheduledAudioSource | null): source is ScheduledAudioSource => source !== null;

/** The whole mix plan. No music and no playable voice ⇒ no sources (the caller encodes a silent video). */
export function planAudioMix(input: AudioMixPlanInput): AudioMixPlan {
  const { audio, durationSec } = input;
  const voice = (audio.voice ?? []).map((clip) => voiceSource(clip, input)).filter(isScheduled);
  const music = (audio.musicClips ?? []).map((clip) => musicSource(clip, input)).filter(isScheduled);
  return {
    durationSec,
    sources: [...music, ...voice],
    musicEnvelope: music.length > 0 ? busEnvelope(voice, durationSec, audio.ducking) : [],
  };
}
