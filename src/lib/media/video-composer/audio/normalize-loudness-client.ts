/**
 * ADR-957 §3.19 — **the mix's loudness normalisation, off the main thread**: the Web Worker client of `normalizeLoudness`,
 * with the SAME function on the main thread as the safety net (no Worker · CSP · jest). Built on the one RPC of the app
 * (`lib/workers`).
 *
 * Why a Worker (measured 2026-12-06, Node 22, stereo 48 kHz): `normalizeLoudness` is 0.9 s for 30 s and 1.5 s for 60 s
 * when gain alone is enough, and 3.5–4.7 s when the limiter works (the 4× true-peak interpolator runs five times). That
 * was ONE main-thread task after every level/fade change — the editor froze while the video played. Not chunks with
 * `yieldToMain`: the same seconds would still compete with the playing video for the one thread.
 *
 * 🔑 **One Worker per call**: abort = `dispose` = `terminate` — the math is synchronous inside the Worker, so a cancel
 *   message would only be read AFTER it finished. A killed Worker costs nothing to the next mix (a newer one is spawned).
 * 🔑 **Zero-copy**: the channels MOVE to the Worker and the result channels move back. ⚠️ The caller's channels are
 *   detached after the call — pass copies (`render-audio-mix.ts` passes `slice()`s, the rendered buffer keeps its own).
 * 🔑 **Bit-identical**: the Worker runs the SAME `normalizeLoudness` on the same Float32 samples (anchor:
 *   `audio-loudness-worker.test.ts`).
 *
 * @related `normalize-loudness.worker.ts` · `normalize-loudness-worker-spawn.ts` · `render-audio-mix.ts` (the caller)
 * @module lib/media/video-composer/audio/normalize-loudness-client
 */

import { createWorkerRpcClient } from '@/lib/workers/worker-rpc-client';
import type { WorkerLike } from '@/lib/workers/worker-rpc-protocol';

import type { PcmAudio } from './loudness';
import { normalizeLoudness, type NormalizedLoudness } from './normalize-loudness';
import { spawnLoudnessWorker } from './normalize-loudness-worker-spawn';
import { channelBuffersOf } from './pcm-gain';

export interface LoudnessWorkerDeps {
  readonly spawn?: () => WorkerLike | null;
}

/**
 * `normalizeLoudness(audio)` in a Worker. Abort ⇒ the Worker is terminated and the call rejects with the signal's
 * reason (an `AbortError`, as before). A Worker that fails ⇒ rejects with its error (the caller decides the fallback).
 */
export async function normalizeLoudnessOffThread(
  audio: PcmAudio,
  signal?: AbortSignal,
  deps: LoudnessWorkerDeps = {},
): Promise<NormalizedLoudness> {
  const client = createWorkerRpcClient<PcmAudio, NormalizedLoudness>({
    spawn: deps.spawn ?? spawnLoudnessWorker,
    fallback: async (body) => normalizeLoudness(body),
    transferOf: (body) => channelBuffersOf(body.channels),
  });
  try {
    const result = await client.run(audio, { signal });
    if (result.kind === 'ok') return result.value;
    signal?.throwIfAborted();
    throw new Error(`normalizeLoudness worker: ${result.kind === 'failed' ? result.error : result.kind}`);
  } finally {
    client.dispose();
  }
}
