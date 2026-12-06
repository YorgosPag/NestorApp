/**
 * ADR-957 §3.19 — **the Web Worker of the mix's loudness normalisation**: a thin wrapper around `normalizeLoudness`
 * (measurement + true-peak limiter: 0.9–4.7 s of math on the main thread for 30–60 s of stereo, measured 2026-12-06).
 * @related `normalize-loudness.ts` (all the logic — pure) · `normalize-loudness-client.ts` (the caller) ·
 *   `normalize-loudness-worker-spawn.ts` (the ONLY place that starts it) · `lib/workers/worker-rpc-host.ts` (the RPC)
 * @module lib/media/video-composer/audio/normalize-loudness.worker
 *
 * ⚠️ No React / DOM / stores: pure `lib` only (the doctrine of every Worker of the app, ADR-639 · ADR-884 §4.14).
 * 🔑 The output channels MOVE back to the main thread (`transferOf`): a 60 s stereo mix is 23 MB of Float32.
 */

import { serveWorkerRpc } from '@/lib/workers/worker-rpc-host';

import type { PcmAudio } from './loudness';
import { normalizeLoudness, type NormalizedLoudness } from './normalize-loudness';
import { channelBuffersOf } from './pcm-gain';

serveWorkerRpc<PcmAudio, NormalizedLoudness>(self, normalizeLoudness, (result) => channelBuffersOf(result.channels));

// Empty export: the file stays a module under `isolatedModules`.
export {};
