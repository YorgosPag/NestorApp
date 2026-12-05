/**
 * ADR-957 §3.19 — the panel's units (ONE % ↔ dB conversion, fade bounds) and the ducking levels of the mix plan.
 * Panel change → recipe is `audio-edit.test.ts`.
 * Absolute values, not the constants: −6/−12/−18 dB and «off» are decisions — a changed constant must go red.
 */

import {
  clampFadeSec,
  dbToGain,
  dbToVolumePercent,
  duckDepthDb,
  gainAt,
  planAudioMix,
  volumePercentToDb,
  type TimelineDuckingLevel,
} from '../audio';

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

describe('fade bounds', () => {
  it('clamps fades to 0–3 s', () => {
    expect(clampFadeSec(-1)).toBe(0);
    expect(clampFadeSec(1.5)).toBe(1.5);
    expect(clampFadeSec(9)).toBe(3);
  });
});
