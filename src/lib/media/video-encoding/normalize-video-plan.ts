/**
 * ADR-957 §3.9 Β6.1 — the PURE decisions of the browser-side video normalization (HEVC/VP9/AV1 → H.264 + AAC).
 *
 * Kept apart from the mediabunny pipeline (`normalize-video.ts`) so every decision is a plain function with its
 * own anchor: WHAT is refused (and under which name), WHAT happens to the audio, HOW progress is read.
 *
 * Refusals happen BEFORE a single byte is written (feature detection, never browser sniffing — ADR-957 §3.9 Β6):
 *  - `undecodable-source` — this browser has no decoder for the source (HEVC in Chrome needs hardware; Firefox…);
 *  - `hdr-source-unsupported` — HDR (HLG / PQ, often 10-bit on iPhones) into 8-bit H.264 without tone-mapping would
 *    publish a washed-out picture. Named refusal until tone-mapping is MEASURED on real samples (Β6.5);
 *  - `no-encodable-codec` — the only output that saves a listing is H.264; a VP9 fallback (fine for the composer)
 *    would be refused again by the listing's baker.
 *
 * Audio: kept when it can be decoded AND re-encoded as AAC. Otherwise it is DROPPED and the caller says so —
 * the precedent of ADR-957 §3.19 (Giorgio 2026-12-04: a silent video with a clear warning, never a non-AAC track).
 */

import type { EncodableVideoCodec } from './video-encoding-types';

/** What the browser can do with THIS source — measured, never assumed from the user agent. */
export interface NormalizationProbe {
  readonly canDecodeVideo: boolean;
  readonly highDynamicRange: boolean;
  /** The first encodable codec of `VIDEO_ENCODING.codecPreference` for the source geometry, or `null`. */
  readonly encodableVideoCodec: EncodableVideoCodec | null;
}

/**
 * The refusals of a normalization — its OWN vocabulary, deliberately NOT added to `VIDEO_ENCODING_ERROR_CODES`:
 * that union is spread into exhaustive maps of other surfaces (the 3D render failures → `bim3d` i18n keys, the
 * composer's export panel `Record<TimelineExportErrorCode, …>`) that can never meet these causes.
 * Runtime failures of the pipeline (`encoder-stalled`, `encoder-failed`, `webcodecs-unavailable`) stay
 * `VideoEncodingError` — one name per cause, wherever it happens.
 */
export const NORMALIZATION_REFUSALS = ['undecodable-source', 'hdr-source-unsupported', 'no-encodable-codec'] as const;
export type NormalizationRefusal = (typeof NORMALIZATION_REFUSALS)[number];

/** A source this browser cannot normalize — thrown BEFORE a single byte is written. The UI translates `code`. */
export class VideoNormalizationRefusedError extends Error {
  readonly code: NormalizationRefusal;

  constructor(code: NormalizationRefusal) {
    super(`video-normalization: ${code}`);
    this.name = 'VideoNormalizationRefusedError';
    this.code = code;
  }
}

export function isVideoNormalizationRefusedError(err: unknown): err is VideoNormalizationRefusedError {
  return err instanceof VideoNormalizationRefusedError;
}

/** The output codec of a normalization — the one the listing's baker accepts. */
export const NORMALIZED_VIDEO_CODEC: EncodableVideoCodec = 'avc';

/** Why this source cannot be normalized here, or `null`. Order = what the human can act on first. */
export function normalizationRefusal(probe: NormalizationProbe): NormalizationRefusal | null {
  if (!probe.canDecodeVideo) return 'undecodable-source';
  if (probe.highDynamicRange) return 'hdr-source-unsupported';
  if (probe.encodableVideoCodec !== NORMALIZED_VIDEO_CODEC) return 'no-encodable-codec';
  return null;
}

export interface NormalizationAudioProbe {
  readonly present: boolean;
  readonly canDecode: boolean;
  readonly canEncodeAac: boolean;
}

/** `none` = the source is silent · `keep` = re-encoded as AAC · `drop` = lost, and the caller must say so. */
export type NormalizationAudioPlan = 'none' | 'keep' | 'drop';

export function normalizationAudioPlan(audio: NormalizationAudioProbe): NormalizationAudioPlan {
  if (!audio.present) return 'none';
  return audio.canDecode && audio.canEncodeAac ? 'keep' : 'drop';
}

/**
 * Decoder acceleration of a normalization (ADR-957 §3.9 Β6, spike §6): Chrome decodes HEVC ONLY in hardware, so the
 * decode side must not ask for software. The ENCODE side keeps `VIDEO_ENCODING.hardwareAcceleration` — the hardware
 * H.264 encoder was measured to hang without an error (§3.1). `Conversion` cannot split the two; Sink + Source can.
 */
export const NORMALIZATION_DECODE_ACCELERATION = 'no-preference' as const;

/** Fraction 0…1 from the sample clock. An unusable duration reads as 0 — never `NaN` in a progress bar. */
export function normalizationProgress(timestampSec: number, durationSec: number): number {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return 0;
  return Math.min(1, Math.max(0, timestampSec / durationSec));
}
