/**
 * ADR-957 §3.19 — the panel's settings → the recipe (ONE % ↔ dB conversion) and the ducking levels of the mix plan.
 * Absolute values, not the constants: −6/−12/−18 dB and «off» are decisions — a changed constant must go red.
 */

import {
  clampFadeSec,
  dbToGain,
  dbToVolumePercent,
  DEFAULT_AUDIO_SETTINGS,
  duckDepthDb,
  gainAt,
  planAudioMix,
  timelineAudioOf,
  volumePercentToDb,
  withAudioSettings,
  type TimelineDuckingLevel,
} from '../audio';
import { chapter, scene, timeline } from './timeline-fixtures';

const sourceDurationSec = (id: string) => ({ bed: 30, voice: 2 } as Record<string, number>)[id] ?? 0;

function musicGainUnderVoice(ducking: TimelineDuckingLevel | undefined): number {
  const plan = planAudioMix({
    audio: { musicClips: [{ id: 'm', assetId: 'bed', startSec: 0 }], voice: [{ id: 'v1', assetId: 'voice', startSec: 4 }], ducking },
    durationSec: 10,
    sourceDurationSec,
  });
  return gainAt(plan.musicEnvelope, 5);
}

describe('ducking levels', () => {
  it('maps each level to its depth; absent = normal', () => {
    expect(duckDepthDb('gentle')).toBe(-6);
    expect(duckDepthDb('normal')).toBe(-12);
    expect(duckDepthDb('strong')).toBe(-18);
    expect(duckDepthDb(undefined)).toBe(-12);
    expect(duckDepthDb('off')).toBeNull();
  });

  it('dips the music under the voice by the chosen level', () => {
    expect(musicGainUnderVoice('gentle')).toBeCloseTo(dbToGain(-6), 4);
    expect(musicGainUnderVoice('normal')).toBeCloseTo(0.2512, 3);
    expect(musicGainUnderVoice(undefined)).toBeCloseTo(0.2512, 3);
    expect(musicGainUnderVoice('strong')).toBeCloseTo(0.1259, 3);
  });

  it('«off» never dips the music, even under a voice', () => {
    expect(musicGainUnderVoice('off')).toBeCloseTo(1);
  });
});

describe('volume % ↔ dB — the ONE conversion', () => {
  it('is the amplitude ratio: 100 % = 0 dB, 50 % ≈ −6 dB, 0 % = silence floor', () => {
    expect(volumePercentToDb(100)).toBe(0);
    expect(volumePercentToDb(50)).toBeCloseTo(-6.02, 2);
    expect(volumePercentToDb(0)).toBe(-60);
    expect(volumePercentToDb(150)).toBe(0);
    expect(volumePercentToDb(-5)).toBe(-60);
  });

  it('round-trips every whole percent', () => {
    for (let p = 0; p <= 100; p++) expect(dbToVolumePercent(volumePercentToDb(p))).toBe(p);
  });
});

describe('settings → recipe', () => {
  const base = timeline([chapter('c', [scene('s', 2)])]);

  it('clamps fades to 0–3 s', () => {
    expect(clampFadeSec(-1)).toBe(0);
    expect(clampFadeSec(1.5)).toBe(1.5);
    expect(clampFadeSec(9)).toBe(3);
  });

  it('no music ⇒ no audio in the recipe (a silent video), and an existing bed is removed', () => {
    expect(timelineAudioOf(DEFAULT_AUDIO_SETTINGS)).toBeUndefined();
    expect(withAudioSettings(base, DEFAULT_AUDIO_SETTINGS)).toBe(base);
    const withMusic = withAudioSettings(base, { ...DEFAULT_AUDIO_SETTINGS, musicId: 'bed' });
    expect(withAudioSettings(withMusic, DEFAULT_AUDIO_SETTINGS)).not.toHaveProperty('audio');
  });

  it('writes level, fades and ducking into ONE music clip from 0 to the end of the video', () => {
    const audio = timelineAudioOf({ musicId: 'bed', volumePercent: 50, ducking: 'off', fadeInSec: 5, fadeOutSec: 1 });
    expect(audio?.musicClips).toHaveLength(1);
    const clip = audio?.musicClips?.[0];
    expect(clip?.assetId).toBe('bed');
    expect(clip?.startSec).toBe(0);
    expect(clip?.durationSec).toBeUndefined();
    expect(clip?.gainDb).toBeCloseTo(-6.02, 2);
    expect(clip?.fadeInSec).toBe(3);
    expect(clip?.fadeOutSec).toBe(1);
    expect(audio?.ducking).toBe('off');
  });
});
