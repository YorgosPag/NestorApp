/**
 * ADR-957 §3.19 — **the birth of the loudness Worker**: the only `new Worker(new URL(…, import.meta.url))` of the mix's
 * loudness normalisation. A separate file so tests replace it without a bundler.
 *
 * 🔑 `null` instead of an error when the browser has no Worker: the client falls back to the SAME function on the main thread.
 *
 * @module lib/media/video-composer/audio/normalize-loudness-worker-spawn
 */

import type { WorkerLike } from '@/lib/workers/worker-rpc-protocol';

export function spawnLoudnessWorker(): WorkerLike | null {
  if (typeof Worker === 'undefined') return null;
  return new Worker(new URL('./normalize-loudness.worker.ts', import.meta.url), { type: 'module', name: 'loudness' });
}
