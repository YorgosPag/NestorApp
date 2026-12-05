/**
 * ADR-957 §3.19 · Μ4 — the ONE loader of timeline audio: every track downloaded and DECODED before the mix,
 * resampled by the browser to the output rate (`AUDIO_ENCODING.sampleRate`) so the mix never resamples per frame.
 *
 * The download is the SAME function as the image loader's (`fetchTimelineAssetBody`, one error contract); only the
 * decoding differs. All or nothing, ONE typed error that names the asset (`asset-unavailable`).
 * An `AudioBuffer` has no `close()` — dropping the map releases it.
 *
 * @module lib/media/video-composer/audio/load-timeline-audio
 */

import { AUDIO_ENCODING } from '@/config/media-constants';
import { fetchTimelineAssetBody } from '../load-timeline-assets';
import { TimelineCompositionError } from '../timeline-errors';
import type { TimelineAudio, TimelineAudioAssets } from '../timeline-types';

/** `assetId → URL` of every track to load (normally the ids of `collectTimelineAudioIds`). */
export type TimelineAudioSources = Readonly<Record<string, string>>;

/** Every audio asset id the timeline's audio uses, deduplicated, in first-use order. */
export function collectTimelineAudioIds(audio: TimelineAudio | undefined): readonly string[] {
  if (!audio) return [];
  return [...new Set([...collectTimelineMusicIds(audio), ...(audio.voice ?? []).map((clip) => clip.assetId)])];
}

/** The music tracks of the lane, deduplicated, in lane order — what the creator credit (Δ49) must name. */
export function collectTimelineMusicIds(audio: TimelineAudio | undefined): readonly string[] {
  return [...new Set((audio?.musicClips ?? []).map((clip) => clip.assetId))];
}

async function decodeAudio(assetId: string, bytes: ArrayBuffer): Promise<AudioBuffer> {
  // A 1-frame offline context only lends its decoder; `decodeAudioData` resamples to the context's rate.
  const decoder = new OfflineAudioContext({ numberOfChannels: 1, length: 1, sampleRate: AUDIO_ENCODING.sampleRate });
  try {
    return await decoder.decodeAudioData(bytes);
  } catch {
    throw new TimelineCompositionError('asset-unavailable', assetId);
  }
}

/** Downloads and decodes every source in parallel. Rejects with the first failure. */
export async function loadTimelineAudio(sources: TimelineAudioSources, signal?: AbortSignal): Promise<TimelineAudioAssets> {
  const ids = Object.keys(sources);
  const buffers = await Promise.all(
    ids.map(async (id) => decodeAudio(id, await fetchTimelineAssetBody(id, sources[id], signal, (r) => r.arrayBuffer()))),
  );
  signal?.throwIfAborted();
  return new Map(ids.map((id, i) => [id, buffers[i]]));
}
