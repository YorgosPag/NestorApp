/**
 * ADR-957 §3.19 — what the audio panel edits, and the ONE place it becomes part of the recipe.
 *
 * The panel speaks percent (what a person understands); the recipe speaks dB (what a mixer understands). The
 * conversion lives HERE and nowhere else, so «70 %» can never mean two different levels on two screens.
 * Volume is a perceptual scale: 100 % = 0 dB, 50 % ≈ −6 dB, 0 % = silence — the amplitude ratio, as every
 * DAW fader label does (`20·log10(p)`), not a linear dB slider that spends half its travel inaudible.
 *
 * @module lib/media/video-composer/audio/audio-settings
 */

import { AUDIO_MIX } from '@/config/media-constants';
import type { TimelineAudio, TimelineDuckingLevel, VideoTimeline } from '../timeline-types';

/** Fade bounds of the panel, seconds (ADR-957 §3.19: 0–3″). */
export const AUDIO_FADE_RANGE_SEC = { min: 0, max: 3 } as const;

/** Below this the bed is treated as silent: `20·log10(0)` is −∞, which no gain parameter accepts. */
const SILENCE_DB = -60;

export interface TimelineAudioSettings {
  /** A registry id (`config/music-assets`), or `null` ⇒ no music. */
  readonly musicId: string | null;
  /** 0–100. */
  readonly volumePercent: number;
  readonly ducking: TimelineDuckingLevel;
  readonly fadeInSec: number;
  readonly fadeOutSec: number;
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

export function volumePercentToDb(percent: number): number {
  const ratio = clamp(percent, 0, 100) / 100;
  return ratio <= 0 ? SILENCE_DB : Math.max(SILENCE_DB, 20 * Math.log10(ratio));
}

export function dbToVolumePercent(db: number): number {
  return db <= SILENCE_DB ? 0 : Math.round(clamp(10 ** (db / 20), 0, 1) * 100);
}

export function clampFadeSec(sec: number): number {
  return clamp(sec, AUDIO_FADE_RANGE_SEC.min, AUDIO_FADE_RANGE_SEC.max);
}

/** The ducking levels the panel offers, in order (`off` first: «no ducking» is a choice, not an absence). */
export const AUDIO_DUCKING_LEVELS: readonly TimelineDuckingLevel[] = ['off', 'gentle', 'normal', 'strong'];

/** A fresh panel: no music, and the engine's own defaults (`AUDIO_MIX`) for everything else. */
export const DEFAULT_AUDIO_SETTINGS: TimelineAudioSettings = {
  musicId: null,
  volumePercent: dbToVolumePercent(AUDIO_MIX.musicGainDb),
  ducking: 'normal',
  fadeInSec: AUDIO_MIX.musicFadeInSec,
  fadeOutSec: AUDIO_MIX.musicFadeOutSec,
};

/** Id of the panel's one clip. Until the music lane edits clips one by one, the panel owns exactly one. */
const PANEL_MUSIC_CLIP_ID = 'music-1';

/**
 * The panel's settings as the recipe's `TimelineAudio`: ONE clip from 0 to the end of the video, looped if shorter.
 * No music ⇒ `undefined` (a silent video).
 */
export function timelineAudioOf(settings: TimelineAudioSettings): TimelineAudio | undefined {
  if (settings.musicId === null) return undefined;
  return {
    musicClips: [{
      id: PANEL_MUSIC_CLIP_ID,
      assetId: settings.musicId,
      startSec: 0,
      gainDb: volumePercentToDb(settings.volumePercent),
      fadeInSec: clampFadeSec(settings.fadeInSec),
      fadeOutSec: clampFadeSec(settings.fadeOutSec),
    }],
    ducking: settings.ducking,
  };
}

/** The timeline with the panel's audio applied — the SAME object feeds the player, the meter and the export. */
export function withAudioSettings(timeline: VideoTimeline, settings: TimelineAudioSettings): VideoTimeline {
  const audio = timelineAudioOf(settings);
  if (audio === undefined) {
    if (timeline.audio === undefined) return timeline;
    const { audio: _dropped, ...silent } = timeline;
    return silent;
  }
  return { ...timeline, audio };
}
