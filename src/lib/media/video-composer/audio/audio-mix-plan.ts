/**
 * ADR-957 §3.19 — the mix as PURE data: what plays where, and the gain curve of the music bus.
 *
 * Planning is separated from playing (`render-audio-mix.ts`) so that «when does the music duck, and by how much»
 * is answered by plain arithmetic that a test can read, not by Web Audio nodes it cannot.
 *
 * Ducking is SCHEDULED from the voice clips' own windows, never detected from the signal: the timeline already
 * knows when someone speaks, and a schedule is deterministic (Μ4) where a side-chain detector is not.
 *
 * @module lib/media/video-composer/audio/audio-mix-plan
 */

import { AUDIO_MIX } from '@/config/media-constants';
import type { TimelineAudio, TimelineDuckingLevel, TimelineMusicBed, TimelineVoiceClip } from '../timeline-types';

/** A point of a gain curve; the curve is linear in GAIN between consecutive points. */
export interface GainPoint {
  readonly timeSec: number;
  readonly gain: number;
}

export interface ScheduledAudioSource {
  readonly bus: 'music' | 'voice';
  readonly assetId: string;
  readonly whenSec: number;
  readonly offsetSec: number;
  readonly durationSec: number;
  readonly loop: boolean;
  /** Linear gain of the source itself (the music bus curve is applied on top). */
  readonly gain: number;
}

export interface AudioMixPlan {
  readonly durationSec: number;
  readonly sources: readonly ScheduledAudioSource[];
  /** Fades × ducking × bed level, sampled at every breakpoint. Empty ⇒ no music. */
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

export function dbToGain(db: number): number {
  return 10 ** (db / 20);
}

function voiceSource(clip: TimelineVoiceClip, input: AudioMixPlanInput): ScheduledAudioSource | null {
  const offsetSec = Math.max(0, clip.offsetSec ?? 0);
  const available = input.sourceDurationSec(clip.assetId) - offsetSec;
  const wanted = clip.durationSec ?? available;
  const durationSec = Math.min(wanted, available, input.durationSec - clip.startSec);
  if (!(durationSec > 0) || clip.startSec < 0) return null;
  return {
    bus: 'voice',
    assetId: clip.assetId,
    whenSec: clip.startSec,
    offsetSec,
    durationSec,
    loop: false,
    gain: dbToGain(clip.gainDb ?? 0),
  };
}

function musicSource(music: TimelineMusicBed, durationSec: number): ScheduledAudioSource {
  return { bus: 'music', assetId: music.assetId, whenSec: 0, offsetSec: 0, durationSec, loop: music.loop ?? true, gain: 1 };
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

function fadeCurve(music: TimelineMusicBed, durationSec: number): GainPoint[] {
  const fadeIn = Math.min(music.fadeInSec ?? AUDIO_MIX.musicFadeInSec, durationSec / 2);
  const fadeOut = Math.min(music.fadeOutSec ?? AUDIO_MIX.musicFadeOutSec, durationSec / 2);
  return [
    { timeSec: 0, gain: fadeIn > 0 ? 0 : 1 },
    { timeSec: fadeIn, gain: 1 },
    { timeSec: durationSec - fadeOut, gain: 1 },
    { timeSec: durationSec, gain: fadeOut > 0 ? 0 : 1 },
  ];
}

/** Product of the fade and duck curves, sampled at the union of their breakpoints. */
function musicEnvelope(
  music: TimelineMusicBed,
  voice: readonly ScheduledAudioSource[],
  durationSec: number,
  ducking: TimelineDuckingLevel | undefined,
): GainPoint[] {
  const bed = dbToGain(music.gainDb ?? AUDIO_MIX.musicGainDb);
  const fades = fadeCurve(music, durationSec);
  const ducks = duckCurve(duckIntervals(voice), ducking);
  const times = [...new Set([...fades, ...ducks].map((p) => p.timeSec))]
    .filter((t) => t >= 0 && t <= durationSec)
    .sort((a, b) => a - b);
  return times.map((timeSec) => ({ timeSec, gain: bed * gainAt(fades, timeSec) * gainAt(ducks, timeSec) }));
}

/** The whole mix plan. No music and no playable voice ⇒ no sources (the caller encodes a silent video). */
export function planAudioMix(input: AudioMixPlanInput): AudioMixPlan {
  const { audio, durationSec } = input;
  const voice = (audio.voice ?? [])
    .map((clip) => voiceSource(clip, input))
    .filter((source): source is ScheduledAudioSource => source !== null);
  const music = audio.music;
  return {
    durationSec,
    sources: music ? [musicSource(music, durationSec), ...voice] : voice,
    musicEnvelope: music ? musicEnvelope(music, voice, durationSec, audio.ducking) : [],
  };
}
