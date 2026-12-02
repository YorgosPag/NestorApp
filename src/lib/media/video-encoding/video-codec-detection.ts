/**
 * ADR-957 Μ3 / Μ10 — codec detection of the shared video encoder.
 *
 * Asks the browser for the first codec of `VIDEO_ENCODING.codecPreference` (H.264 → VP9) that can
 * encode the REAL output geometry. The codec string (profile/level) is built by Mediabunny per
 * dimension — a fixed `avc1.4D401F` (Level 3.1) does not describe a 1080×1920 reel.
 *
 * The probe asks with the SAME `VIDEO_ENCODING.hardwareAcceleration` the encode uses
 * (`encode-canvas-video.ts`, ADR-957 §3.1): approving a codec for another acceleration setting
 * would say «H.264» on a browser without a software H.264 encoder and the encode would fail
 * instead of falling back to VP9 (Μ10). `canEncodeVideo` is called directly because its options
 * carry `hardwareAcceleration` (`VideoEncodingAdditionalOptions`) — `getFirstEncodableVideoCodec`
 * forwards it at runtime but does not declare it in its type.
 *
 * ⚠️ Mediabunny memoises `canEncodeVideo` per resolved config for the lifetime of the module.
 */

import { canEncodeVideo, Quality } from 'mediabunny';
import { VIDEO_ENCODING } from '@/config/media-constants';
import { VideoEncodingError } from './video-encoding-errors';
import type { EncodableVideoCodec, VideoCodecProbe } from './video-encoding-types';

export function isWebCodecsAvailable(): boolean {
  return typeof globalThis !== 'undefined' && typeof globalThis.VideoEncoder !== 'undefined';
}

/** Throws `VideoEncodingError('webcodecs-unavailable')` when the WebCodecs API is missing (e.g. Firefox < 130, insecure context). */
export function assertWebCodecsAvailable(): void {
  if (!isWebCodecsAvailable()) {
    throw new VideoEncodingError('webcodecs-unavailable');
  }
}

/** Bitrate-driven quality: a bare number passed to `new Quality(n)` means a 0…1 LEVEL, not bits/s. */
export function bitrateQuality(bitrate: number = VIDEO_ENCODING.defaultBitrate): Quality {
  return new Quality({ bitrate });
}

/**
 * First encodable codec for `probe`, in preference order. Throws when WebCodecs is absent or when
 * no preferred codec can encode this geometry with the encode's acceleration setting.
 */
export async function detectEncodableVideoCodec(probe: VideoCodecProbe): Promise<EncodableVideoCodec> {
  assertWebCodecsAvailable();
  const options = {
    width: probe.width,
    height: probe.height,
    frameRate: probe.frameRate,
    quality: bitrateQuality(probe.bitrate),
    hardwareAcceleration: VIDEO_ENCODING.hardwareAcceleration,
  };
  for (const codec of VIDEO_ENCODING.codecPreference) {
    if (await canEncodeVideo(codec, options)) {
      return codec;
    }
  }
  throw new VideoEncodingError('no-encodable-codec');
}
