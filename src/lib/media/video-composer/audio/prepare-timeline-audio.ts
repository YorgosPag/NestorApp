/**
 * ADR-957 §3.19 — timeline audio → the track the shared encoder muxes, or the REASON there is none.
 *
 * Order matters: the codec is asked FIRST (cheap) and the mix is rendered only when it can be encoded.
 * Where AAC cannot be encoded (Giorgio 2026-12-04): the video is produced WITHOUT sound and the outcome says so,
 * so the preflight can warn for the platforms that expect AAC — never a silent surprise, never a non-AAC track.
 *
 * @module lib/media/video-composer/audio/prepare-timeline-audio
 */

import { AUDIO_ENCODING } from '@/config/media-constants';
import { canEncodeAudioTrack, type EncodeAudioTrack } from '@/lib/media/video-encoding';
import type { TimelineAudio, TimelineAudioAssets } from '../timeline-types';
import { planAudioMix } from './audio-mix-plan';
import type { LoudnessMeasurement } from './loudness';
import type { LoudnessLimit } from './normalize-loudness';
import { renderAudioMix, type RenderedAudioMix } from './render-audio-mix';

/** What happened to the sound of a composed video — serialisable, read by the preflight and the UI. */
export type TimelineAudioReport =
  | { readonly status: 'none' }
  | { readonly status: 'dropped'; readonly reason: 'aac-unavailable' }
  | {
      readonly status: 'included';
      readonly loudness: LoudnessMeasurement;
      readonly normalizationGainDb: number;
      /** Deepest reduction of the true-peak limiter, dB (`0` ⇒ gain alone reached the target). */
      readonly limiterReductionDb: number;
      /** `'true-peak'` ⇒ quieter than the target ON PURPOSE: more would pump (ADR-957 §3.19). */
      readonly limitedBy: LoudnessLimit | null;
    };

export interface PreparedTimelineAudio {
  readonly report: TimelineAudioReport;
  /** Present only when `report.status === 'included'`. */
  readonly track?: EncodeAudioTrack;
}

export interface PrepareTimelineAudioInput {
  readonly audio: TimelineAudio | undefined;
  readonly assets: TimelineAudioAssets;
  readonly durationSec: number;
  readonly signal?: AbortSignal;
}

const NO_AUDIO: PreparedTimelineAudio = { report: { status: 'none' } };

function planFor(input: PrepareTimelineAudioInput, audio: TimelineAudio) {
  return planAudioMix({
    audio,
    durationSec: input.durationSec,
    sourceDurationSec: (assetId) => input.assets.get(assetId)?.duration ?? 0,
  });
}

/**
 * The timeline's audio as THE rendered, normalised mix — or `null` when there is nothing to hear. The ONE path
 * from recipe to samples: the export encodes this buffer and the preview plays this buffer, so what is heard
 * before export is what is published (§3.19 — no second mixer).
 */
export async function mixTimelineAudio(input: PrepareTimelineAudioInput): Promise<RenderedAudioMix | null> {
  if (!input.audio) return null;
  const plan = planFor(input, input.audio);
  if (plan.sources.length === 0) return null;
  return renderAudioMix(plan, input.assets, input.signal);
}

export async function prepareTimelineAudio(input: PrepareTimelineAudioInput): Promise<PreparedTimelineAudio> {
  if (!input.audio || planFor(input, input.audio).sources.length === 0) return NO_AUDIO;
  if (!(await canEncodeAudioTrack(AUDIO_ENCODING))) {
    return { report: { status: 'dropped', reason: 'aac-unavailable' } };
  }
  const mix = await mixTimelineAudio(input);
  if (mix === null) return NO_AUDIO;
  return {
    report: {
      status: 'included',
      loudness: mix.loudness,
      normalizationGainDb: mix.normalizationGainDb,
      limiterReductionDb: mix.limiterReductionDb,
      limitedBy: mix.limitedBy,
    },
    track: { buffer: mix.buffer, codec: AUDIO_ENCODING.codec, bitrate: AUDIO_ENCODING.bitrate },
  };
}
