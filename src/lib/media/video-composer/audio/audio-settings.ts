/**
 * ADR-957 §3.19 — the audio panel's units: the ONE percent ↔ dB conversion, the fade bounds and the ducking levels.
 * Turning a panel change into the recipe is `audio-edit` (`applyAudioEdit`), not this file.
 *
 * The panel speaks percent (what a person understands); the recipe speaks dB (what a mixer understands). The
 * conversion lives HERE and nowhere else, so «70 %» can never mean two different levels on two screens.
 * Volume is a perceptual scale: 100 % = 0 dB, 50 % ≈ −6 dB, 0 % = silence — the amplitude ratio, as every
 * DAW fader label does (`20·log10(p)`), not a linear dB slider that spends half its travel inaudible.
 *
 * @module lib/media/video-composer/audio/audio-settings
 */

import type { TimelineDuckingLevel } from '../timeline-types';

/** Fade bounds of the panel, seconds (ADR-957 §3.19: 0–3″). */
export const AUDIO_FADE_RANGE_SEC = { min: 0, max: 3 } as const;

/** Below this the bed is treated as silent: `20·log10(0)` is −∞, which no gain parameter accepts. */
const SILENCE_DB = -60;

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
