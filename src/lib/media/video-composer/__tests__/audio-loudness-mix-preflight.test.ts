/**
 * ADR-957 §3.19 — loudness (ITU BS.1770) · the mix plan (ducking = Audacity Auto Duck) · audio preflight.
 *
 * The loudness anchor is the EBU Tech 3341 reference: a stereo 1 kHz sine at −23 dBFS reads −23 LUFS (±0.1 LU).
 */

import { AUDIO_ENCODING, AUDIO_MIX } from '@/config/media-constants';
import { VIDEO_PLATFORM_IDS } from '@/config/video-platform-specs';
import {
  dbToGain,
  duckIntervals,
  gainAt,
  integratedLoudness,
  normalizationGainDb,
  planAudioMix,
  truePeak,
  type PcmAudio,
  type ScheduledAudioSource,
  type TimelineAudioReport,
} from '../audio';
import { audioFormatViolations, audioPreflightIssues, videoPreflight } from '../preflight';
import { chapter, scene, timeline } from './timeline-fixtures';

function sine(options: { freq: number; amplitude: number; seconds: number; sampleRate: number; phase?: number }): Float32Array {
  const { freq, amplitude, seconds, sampleRate, phase = 0 } = options;
  const data = new Float32Array(Math.round(seconds * sampleRate));
  for (let i = 0; i < data.length; i++) data[i] = amplitude * Math.sin((2 * Math.PI * freq * i) / sampleRate + phase);
  return data;
}

function stereo(channel: Float32Array, sampleRate: number): PcmAudio {
  return { sampleRate, channels: [channel, channel.slice()] };
}

describe('integratedLoudness — ITU BS.1770', () => {
  it.each([48_000, 44_100])('stereo 1 kHz sine at −23 dBFS reads −23 LUFS at %i Hz (EBU Tech 3341)', (sampleRate) => {
    const tone = sine({ freq: 1000, amplitude: 10 ** (-23 / 20), seconds: 5, sampleRate });
    expect(integratedLoudness(stereo(tone, sampleRate))).toBeCloseTo(-23, 1);
  });

  it('the relative gate drops the quiet parts (EBU Tech 3341 test 3: 10 s −36 · 60 s −23 · 10 s −36 dBFS ⇒ −23 ±0.1)', () => {
    const sampleRate = 48_000;
    const parts = [
      sine({ freq: 1000, amplitude: 10 ** (-36 / 20), seconds: 10, sampleRate }),
      sine({ freq: 1000, amplitude: 10 ** (-23 / 20), seconds: 60, sampleRate }),
      sine({ freq: 1000, amplitude: 10 ** (-36 / 20), seconds: 10, sampleRate }),
    ];
    const joined = new Float32Array(parts.reduce((n, part) => n + part.length, 0));
    parts.reduce((offset, part) => (joined.set(part, offset), offset + part.length), 0);
    expect(Math.abs(integratedLoudness(stereo(joined, sampleRate)) + 23)).toBeLessThanOrEqual(0.1);
  });

  it('digital silence is −Infinity, for both measures', () => {
    const silence = stereo(new Float32Array(48_000), 48_000);
    expect(integratedLoudness(silence)).toBe(Number.NEGATIVE_INFINITY);
    expect(truePeak(silence)).toBe(Number.NEGATIVE_INFINITY);
  });
});

describe('truePeak — 4× oversampling', () => {
  it('finds the inter-sample peak a sample-peak meter misses (fs/4 sine at 45°)', () => {
    const sampleRate = 48_000;
    const tone = sine({ freq: sampleRate / 4, amplitude: 1, seconds: 0.5, sampleRate, phase: Math.PI / 4 });
    const samplePeakDb = 20 * Math.log10(Math.max(...Array.from(tone, Math.abs)));
    expect(samplePeakDb).toBeCloseTo(-3.01, 1);
    expect(truePeak(stereo(tone, sampleRate))).toBeGreaterThan(-0.5);
  });
});

describe('normalizationGainDb', () => {
  it('brings the mix to the target when the peak allows it', () => {
    expect(normalizationGainDb({ integratedLufs: -23, truePeakDbtp: -20 }, -14, -1)).toBeCloseTo(9);
  });
  it('stops at the true-peak ceiling', () => {
    expect(normalizationGainDb({ integratedLufs: -23, truePeakDbtp: -5 }, -14, -1)).toBeCloseTo(4);
  });
  it('never touches silence', () => {
    const silent = { integratedLufs: Number.NEGATIVE_INFINITY, truePeakDbtp: Number.NEGATIVE_INFINITY };
    expect(normalizationGainDb(silent, -14, -1)).toBe(0);
  });
});

function voiceAt(whenSec: number, durationSec: number): ScheduledAudioSource {
  return { bus: 'voice', clipId: `v-${whenSec}`, assetId: 'v', whenSec, offsetSec: 0, durationSec, loop: false, envelope: [] };
}

describe('duckIntervals — Audacity «maximum pause»', () => {
  it('merges voice windows closer than the maximum pause and keeps the others apart', () => {
    // Unsorted input. 3 → 3.5 is a 0.5 s pause (merged); 4.5 → 5 is 0.5 s (merged too).
    expect(duckIntervals([voiceAt(5, 1), voiceAt(1, 2), voiceAt(3.5, 1)])).toEqual([{ start: 1, end: 6 }]);
  });

  it('a pause of at least the maximum keeps two ducks', () => {
    expect(duckIntervals([voiceAt(0, 1), voiceAt(1 + AUDIO_MIX.duckMaxPauseSec, 1)])).toHaveLength(2);
  });
});

describe('planAudioMix', () => {
  const durations: Record<string, number> = { bed: 30, voice: 2, long: 60 };
  const sourceDurationSec = (id: string) => durations[id] ?? 0;

  it('ducks the music BUS by the Audacity amount under a voice; the CLIP carries its own outer fades', () => {
    const plan = planAudioMix({
      audio: { musicClips: [{ id: 'm', assetId: 'bed', startSec: 0 }], voice: [{ id: 'v1', assetId: 'voice', startSec: 4 }] },
      durationSec: 10,
      sourceDurationSec,
    });
    const bus = plan.musicEnvelope;
    // Absolute value, NOT the constant: −12 dB is Giorgio's decision (Audacity default), a changed constant must go red.
    expect(gainAt(bus, 5)).toBeCloseTo(0.2512, 3);
    expect(dbToGain(-12)).toBeCloseTo(0.2512, 3);
    expect(gainAt(bus, 4 - AUDIO_MIX.duckFadeDownSec)).toBeCloseTo(1);
    expect(gainAt(bus, 6 + AUDIO_MIX.duckFadeUpSec)).toBeCloseTo(1);
    const clip = plan.sources.find((source) => source.bus === 'music')?.envelope ?? [];
    expect(gainAt(clip, 0)).toBe(0);
    expect(gainAt(clip, 10)).toBe(0);
    expect(gainAt(clip, 2)).toBeCloseTo(dbToGain(AUDIO_MIX.musicGainDb));
  });

  it('clips a voice to the video and to its source, and drops one that starts after the end', () => {
    const plan = planAudioMix({
      audio: {
        voice: [
          { id: 'a', assetId: 'long', startSec: 8 },
          { id: 'b', assetId: 'voice', startSec: 1, offsetSec: 1.5 },
          { id: 'c', assetId: 'voice', startSec: 12 },
        ],
      },
      durationSec: 10,
      sourceDurationSec,
    });
    expect(plan.sources.map((s) => [s.whenSec, s.durationSec])).toEqual([
      [8, 2],
      [1, 0.5],
    ]);
    expect(plan.musicEnvelope).toEqual([]);
  });

  it('no music and no voice ⇒ nothing to play', () => {
    expect(planAudioMix({ audio: {}, durationSec: 10, sourceDurationSec }).sources).toEqual([]);
  });
});

describe('audioPreflightIssues', () => {
  it('our ONE output format meets every platform that states an audio requirement', () => {
    const included: TimelineAudioReport = {
      status: 'included',
      loudness: { integratedLufs: AUDIO_MIX.targetLufs, truePeakDbtp: -3 },
      normalizationGainDb: 0,
      limiterReductionDb: 0,
      limitedBy: null,
    };
    expect(audioPreflightIssues(included, VIDEO_PLATFORM_IDS)).toEqual([]);
  });

  it('a dropped track names the chosen platforms that require AAC', () => {
    const issues = audioPreflightIssues({ status: 'dropped', reason: 'aac-unavailable' }, ['tiktok', 'instagram-reels', 'facebook-reels']);
    expect(issues).toEqual([
      { kind: 'audio-dropped', reason: 'aac-unavailable', platforms: ['instagram-reels', 'facebook-reels'] },
    ]);
  });

  it('judges a format against a platform requirement', () => {
    const mono441 = { ...AUDIO_ENCODING, sampleRate: 44_100, numberOfChannels: 1, bitrate: 96_000 };
    expect(audioFormatViolations(mono441, { acceptedCodecs: ['aac'], sampleRate: 48_000, minChannels: 2, minBitrate: 128_000 }))
      .toEqual(['sample-rate', 'channels', 'bitrate']);
  });

  it('warns when the mix is off target or over the ceiling after normalisation', () => {
    const report: TimelineAudioReport = {
      status: 'included',
      loudness: { integratedLufs: AUDIO_MIX.targetLufs - 4, truePeakDbtp: -0.2 },
      normalizationGainDb: 3,
      limiterReductionDb: 0,
      limitedBy: null,
    };
    const issues = audioPreflightIssues(report, []);
    expect(issues.map((issue) => issue.kind)).toEqual(['loudness-off-target', 'true-peak-over']);
    expect(issues[0]).not.toHaveProperty('limitedBy');
  });

  it('quiet ON PURPOSE (the peaks capped the limiter) says why — and only when quieter, never louder', () => {
    const quiet: TimelineAudioReport = {
      status: 'included',
      loudness: { integratedLufs: AUDIO_MIX.targetLufs - 3, truePeakDbtp: AUDIO_MIX.truePeakCeilingDbtp },
      normalizationGainDb: 5,
      limiterReductionDb: AUDIO_MIX.limiter.maxReductionDb,
      limitedBy: 'true-peak',
    };
    expect(audioPreflightIssues(quiet, [])).toEqual([
      { kind: 'loudness-off-target', integratedLufs: AUDIO_MIX.targetLufs - 3, targetLufs: AUDIO_MIX.targetLufs, limitedBy: 'true-peak' },
    ]);
    const loud = { ...quiet, loudness: { ...quiet.loudness, integratedLufs: AUDIO_MIX.targetLufs + 3 } };
    expect(audioPreflightIssues(loud, [])[0]).not.toHaveProperty('limitedBy');
  });

  it('no audio ⇒ no audio warning', () => {
    expect(audioPreflightIssues({ status: 'none' }, VIDEO_PLATFORM_IDS)).toEqual([]);
  });

  it('the ONE preflight carries the audio warnings, and judges no audio it was not given', () => {
    const tl = timeline([chapter('c', [scene('s', 5)])]);
    const dropped: TimelineAudioReport = { status: 'dropped', reason: 'aac-unavailable' };
    expect(videoPreflight({ timeline: tl, platforms: [], audio: dropped }).map((issue) => issue.kind)).toEqual(['audio-dropped']);
    expect(videoPreflight({ timeline: tl, platforms: [] })).toEqual([]);
  });
});
