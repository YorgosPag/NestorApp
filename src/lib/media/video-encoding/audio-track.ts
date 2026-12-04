/**
 * ADR-957 §3.19 — the audio track of the shared encoder: detection + an INTERLEAVED feeder.
 *
 * The mix arrives as one `AudioBuffer` (rendered offline by the composer). It is NOT handed to the muxer in one
 * piece: it is cut into chunks of `AUDIO_CHUNK_SEC` and each chunk is added when the video clock reaches it, so
 * the muxer receives audio and video interleaved (bounded memory, and backpressure is respected on both tracks —
 * the same pattern as ffmpeg's interleaving muxers).
 *
 * Only AAC (platform requirement, see the composer's `AUDIO_ENCODING`). Where the browser cannot encode AAC
 * (every desktop Linux build of Chrome, ADR-957 §4.3) the CALLER drops the track and says so — Giorgio's decision
 * 2026-12-04: a silent video with a clear warning, never a non-AAC track a platform would refuse.
 *
 * ⚠️ ADR-957 §4.1 term 3: `mediabunny` is imported ONLY inside `src/lib/media/video-encoding/`.
 */

import { AudioBufferSource, canEncodeAudio, Quality } from 'mediabunny';
import type { EncodeAudioTrack, AudioCodecProbe } from './video-encoding-types';

/** Length of one interleaved audio chunk, seconds. */
const AUDIO_CHUNK_SEC = 1;

/** True when this browser can encode `probe` (codec · rate · channels · bitrate) with WebCodecs. */
export async function canEncodeAudioTrack(probe: AudioCodecProbe): Promise<boolean> {
  if (typeof AudioEncoder === 'undefined') return false;
  try {
    return await canEncodeAudio(probe.codec, {
      numberOfChannels: probe.numberOfChannels,
      sampleRate: probe.sampleRate,
      quality: new Quality({ bitrate: probe.bitrate }),
    });
  } catch {
    return false;
  }
}

export function createAudioBufferSource(track: EncodeAudioTrack, startTimestamp: number): AudioBufferSource {
  return new AudioBufferSource(
    { codec: track.codec, quality: new Quality({ bitrate: track.bitrate }) },
    { startTimestamp },
  );
}

/** Copy of `[from, to)` frames of `buffer` as a standalone `AudioBuffer`. */
function sliceAudioBuffer(buffer: AudioBuffer, from: number, to: number): AudioBuffer {
  const chunk = new AudioBuffer({
    length: to - from,
    numberOfChannels: buffer.numberOfChannels,
    sampleRate: buffer.sampleRate,
  });
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    chunk.copyToChannel(buffer.getChannelData(c).subarray(from, to), c);
  }
  return chunk;
}

export interface AudioFeeder {
  /** Adds every chunk that starts before `untilSec` (video clock). */
  feedUntil(untilSec: number): Promise<void>;
  /** Adds what is left. */
  feedRest(): Promise<void>;
}

/**
 * Feeds `track.buffer` from `startSec` on. `guard` wraps each add (watchdog + abort, ADR-957 §3.2).
 */
export function createAudioFeeder(
  source: AudioBufferSource,
  track: EncodeAudioTrack,
  startSec: number,
  guard: <T>(step: Promise<T>) => Promise<T>,
): AudioFeeder {
  const { buffer } = track;
  const chunkFrames = Math.round(AUDIO_CHUNK_SEC * buffer.sampleRate);
  let cursor = Math.min(buffer.length, Math.round(startSec * buffer.sampleRate));

  async function addUntilFrame(limit: number): Promise<void> {
    while (cursor < Math.min(limit, buffer.length)) {
      const end = Math.min(cursor + chunkFrames, buffer.length);
      await guard(source.add(sliceAudioBuffer(buffer, cursor, end)));
      cursor = end;
    }
  }

  return {
    feedUntil: (untilSec) => addUntilFrame(Math.ceil(untilSec * buffer.sampleRate)),
    feedRest: async () => {
      await addUntilFrame(buffer.length);
      source.close();
    },
  };
}
