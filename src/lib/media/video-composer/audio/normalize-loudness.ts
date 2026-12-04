/**
 * ADR-957 §3.19 — loudness normalisation of a rendered mix: the FFmpeg `loudnorm` order, linear first.
 *
 * 1. **Gain only** when one gain reaches `AUDIO_MIX.targetLufs` with the true peak under the ceiling (Spotify
 *    "Normal": a quiet track is lifted only as far as its peak headroom allows). Exact, no second pass.
 * 2. **Gain + true-peak limiter** otherwise (loudnorm's dynamic fallback): the gain may exceed the peak headroom by
 *    at most `AUDIO_MIX.limiter.maxReductionDb`, and the limiter (`true-peak-limiter.ts`) holds the ceiling. A
 *    limiter lowers the loudness a little ⇒ ONE corrective pass if the result is short by more than
 *    `AUDIO_MIX.limiterCorrectionLu` (deterministic, never a loop).
 * 3. Target out of reach within that cap ⇒ `limitedBy: 'true-peak'`: the mix stays quieter ON PURPOSE (no pumping)
 *    and the preflight says why instead of a bare "off target".
 *
 * Pure: the input is never written. The returned measurement is of the OUTPUT.
 *
 * @module lib/media/video-composer/audio/normalize-loudness
 */

import { AUDIO_MIX } from '@/config/media-constants';
import { dbToGain } from './audio-mix-plan';
import { integratedLoudness, measureLoudness, normalizationGainDb, type LoudnessMeasurement, type PcmAudio } from './loudness';
import { scaleChannels } from './pcm-gain';
import { limitTruePeak, type LimitedAudio } from './true-peak-limiter';

/** Why a normalised mix stayed under the target: its peaks, which the limiter may lower only so far. */
export type LoudnessLimit = 'true-peak';

export interface NormalizedLoudness {
  readonly channels: readonly Float32Array[];
  /** Loudness of the OUTPUT. */
  readonly loudness: LoudnessMeasurement;
  /** Gain applied before the limiter, dB. */
  readonly gainDb: number;
  /** Deepest reduction of the true-peak limiter, dB. `0` ⇒ gain alone was enough. */
  readonly limiterReductionDb: number;
  /** `'true-peak'` ⇒ the target was out of reach within `maxReductionDb`; `null` ⇒ reached (or silence). */
  readonly limitedBy: LoudnessLimit | null;
}

function gained(audio: PcmAudio, gainDb: number): PcmAudio {
  if (gainDb === 0) return audio;
  return { sampleRate: audio.sampleRate, channels: scaleChannels(audio.channels, dbToGain(gainDb)) };
}

interface LimitedPass {
  readonly limited: LimitedAudio;
  readonly integratedLufs: number;
}

function limitedAt(audio: PcmAudio, gainDb: number): LimitedPass {
  const limited = limitTruePeak(gained(audio, gainDb), {
    ceilingDbtp: AUDIO_MIX.truePeakCeilingDbtp,
    lookaheadSec: AUDIO_MIX.limiter.lookaheadSec,
    releaseSec: AUDIO_MIX.limiter.releaseSec,
  });
  return { limited, integratedLufs: integratedLoudness({ sampleRate: audio.sampleRate, channels: limited.channels }) };
}

function gainOnly(audio: PcmAudio, measured: LoudnessMeasurement, gainDb: number): NormalizedLoudness {
  // A single linear gain shifts both measures by exactly `gainDb` — no second pass over the samples.
  const loudness = { integratedLufs: measured.integratedLufs + gainDb, truePeakDbtp: measured.truePeakDbtp + gainDb };
  return { channels: gained(audio, gainDb).channels, loudness, gainDb, limiterReductionDb: 0, limitedBy: null };
}

/** Brings `audio` to `AUDIO_MIX.targetLufs` under `AUDIO_MIX.truePeakCeilingDbtp` — gain first, limiter if needed. */
export function normalizeLoudness(audio: PcmAudio): NormalizedLoudness {
  const measured = measureLoudness(audio);
  const linearDb = normalizationGainDb(measured, AUDIO_MIX.targetLufs, AUDIO_MIX.truePeakCeilingDbtp);
  const toTargetDb = AUDIO_MIX.targetLufs - measured.integratedLufs;
  if (!Number.isFinite(toTargetDb) || toTargetDb <= linearDb) return gainOnly(audio, measured, linearDb);
  const capDb = linearDb + AUDIO_MIX.limiter.maxReductionDb;
  let gainDb = Math.min(toTargetDb, capDb);
  let pass = limitedAt(audio, gainDb);
  const shortLu = AUDIO_MIX.targetLufs - pass.integratedLufs;
  if (shortLu > AUDIO_MIX.limiterCorrectionLu && gainDb < capDb) {
    gainDb = Math.min(capDb, gainDb + shortLu);
    pass = limitedAt(audio, gainDb);
  }
  return {
    channels: pass.limited.channels,
    loudness: { integratedLufs: pass.integratedLufs, truePeakDbtp: pass.limited.truePeakDbtp },
    gainDb,
    limiterReductionDb: pass.limited.maxReductionDb,
    limitedBy: toTargetDb > capDb ? 'true-peak' : null,
  };
}
