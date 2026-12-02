/**
 * ADR-957 Μ3 / Μ10 — codec detection of the shared video encoder.
 *
 * Asks the browser for the first codec of `VIDEO_ENCODING.codecPreference` (H.264 → VP9) that can
 * encode the REAL output geometry. The codec string (profile/level) is built by Mediabunny per
 * dimension — a fixed `avc1.4D401F` (Level 3.1) does not describe a 1080×1920 reel.
 *
 * ⚠️ Mediabunny memoises `canEncodeVideo` per resolved config for the lifetime of the module.
 */

import { getFirstEncodableVideoCodec, Quality } from 'mediabunny';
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

function isEncodableVideoCodec(codec: string): codec is EncodableVideoCodec {
  return (VIDEO_ENCODING.codecPreference as ReadonlyArray<string>).includes(codec);
}

/** Bitrate-driven quality: a bare number passed to `new Quality(n)` means a 0…1 LEVEL, not bits/s. */
export function bitrateQuality(bitrate: number = VIDEO_ENCODING.defaultBitrate): Quality {
  return new Quality({ bitrate });
}

/**
 * First encodable codec for `probe`, in preference order. Throws when WebCodecs is absent or when
 * no preferred codec can encode this geometry.
 */
export async function detectEncodableVideoCodec(probe: VideoCodecProbe): Promise<EncodableVideoCodec> {
  assertWebCodecsAvailable();
  const codec = await getFirstEncodableVideoCodec([...VIDEO_ENCODING.codecPreference], {
    width: probe.width,
    height: probe.height,
    frameRate: probe.frameRate,
    quality: bitrateQuality(probe.bitrate),
  });
  if (codec === null || !isEncodableVideoCodec(codec)) {
    throw new VideoEncodingError('no-encodable-codec');
  }
  return codec;
}
