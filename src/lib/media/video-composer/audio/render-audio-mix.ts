/**
 * ADR-957 §3.19 — plays an `AudioMixPlan` OFFLINE into one `AudioBuffer`, then normalises its loudness.
 *
 * `OfflineAudioContext` renders as fast as the CPU allows and the result depends only on the plan and the decoded
 * buffers (Μ4) — no real-time clock, no device. The buffer goes to the shared encoder as ONE audio track, so the
 * picture and the sound are muxed by the same `Output` and cannot drift apart.
 *
 * Loudness: `normalize-loudness.ts` — one gain to `AUDIO_MIX.targetLufs` under `AUDIO_MIX.truePeakCeilingDbtp`, and the
 * true-peak limiter only when gain alone cannot reach it. The FINAL measurement is returned for the preflight.
 * It runs in a Worker (`normalize-loudness-client.ts`: 0.9–4.7 s of math, measured): the rendered buffer keeps its
 * samples, the Worker gets COPIES. A Worker that fails ⇒ the SAME function on the main thread, from the buffer that
 * still holds the samples (belt-and-suspenders, logged) — the mix is never lost to a Worker.
 *
 * @module lib/media/video-composer/audio/render-audio-mix
 */

import { AUDIO_ENCODING, AUDIO_MIX } from '@/config/media-constants';
import { createModuleLogger } from '@/lib/telemetry';
import type { AudioMixPlan, GainPoint, ScheduledAudioSource } from './audio-mix-plan';
import type { LoudnessMeasurement, PcmAudio } from './loudness';
import { normalizeLoudness, type LoudnessLimit, type NormalizedLoudness } from './normalize-loudness';
import { normalizeLoudnessOffThread } from './normalize-loudness-client';
import type { TimelineAudioAssets } from '../timeline-types';

const logger = createModuleLogger('render-audio-mix');

export interface RenderedAudioMix {
  readonly buffer: AudioBuffer;
  /** Loudness AFTER normalisation. */
  readonly loudness: LoudnessMeasurement;
  /** Gain the normaliser applied (before the limiter), dB. */
  readonly normalizationGainDb: number;
  /** Deepest reduction of the true-peak limiter, dB. `0` ⇒ gain alone was enough. */
  readonly limiterReductionDb: number;
  /** `'true-peak'` ⇒ the loudness target was out of reach without pumping (ADR-957 §3.19). */
  readonly limitedBy: LoudnessLimit | null;
}

function applyEnvelope(param: AudioParam, envelope: readonly GainPoint[]): void {
  const [first, ...rest] = envelope;
  if (!first) return;
  param.setValueAtTime(first.gain, first.timeSec);
  for (const point of rest) param.linearRampToValueAtTime(point.gain, point.timeSec);
}

function scheduleSource(
  ctx: OfflineAudioContext,
  source: ScheduledAudioSource,
  buffer: AudioBuffer,
  destination: AudioNode,
): void {
  const node = ctx.createBufferSource();
  node.buffer = buffer;
  node.loop = source.loop;
  const gain = ctx.createGain();
  applyEnvelope(gain.gain, source.envelope);
  node.connect(gain).connect(destination);
  if (source.loop) {
    // A trimmed head plays once from `offsetSec`, then the whole source repeats (`loopStart` 0) until the clip ends.
    node.start(source.whenSec, source.offsetSec);
    node.stop(source.whenSec + source.durationSec);
  } else {
    node.start(source.whenSec, source.offsetSec, source.durationSec);
  }
}

function requireBuffer(assets: TimelineAudioAssets, assetId: string): AudioBuffer {
  const buffer = assets.get(assetId);
  if (!buffer) throw new RangeError(`renderAudioMix: audio asset "${assetId}" is not loaded`);
  return buffer;
}

/** The buffer's samples — `copy` ⇒ fresh arrays the Worker may take (transfer detaches them). */
function pcmOf(buffer: AudioBuffer, copy: boolean): PcmAudio {
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => {
    const data = buffer.getChannelData(i);
    return copy ? data.slice() : data;
  });
  return { sampleRate: buffer.sampleRate, channels };
}

/** Off the main thread; a failed Worker (never an abort) ⇒ the same function here, from the untouched buffer. */
async function normalizedOf(buffer: AudioBuffer, signal: AbortSignal | undefined): Promise<NormalizedLoudness> {
  try {
    return await normalizeLoudnessOffThread(pcmOf(buffer, true), signal);
  } catch (error: unknown) {
    signal?.throwIfAborted();
    logger.warn('loudness worker failed — normalising on the main thread', { error: String(error) });
    return normalizeLoudness(pcmOf(buffer, false));
  }
}

/** Writes the normalised samples back into the rendered buffer (no-op for a channel returned as it was). */
function writeChannels(buffer: AudioBuffer, channels: readonly Float32Array[]): void {
  channels.forEach((channel, c) => {
    const target = buffer.getChannelData(c);
    if (channel !== target) target.set(channel);
  });
}

async function renderPlan(plan: AudioMixPlan, assets: TimelineAudioAssets): Promise<AudioBuffer> {
  const { sampleRate, numberOfChannels } = AUDIO_ENCODING;
  const length = Math.max(1, Math.ceil(plan.durationSec * sampleRate));
  const ctx = new OfflineAudioContext({ numberOfChannels, length, sampleRate });
  const musicBus = ctx.createGain();
  musicBus.connect(ctx.destination);
  applyEnvelope(musicBus.gain, plan.musicEnvelope);
  for (const source of plan.sources) {
    const bus = source.bus === 'music' ? musicBus : ctx.destination;
    scheduleSource(ctx, source, requireBuffer(assets, source.assetId), bus);
  }
  return ctx.startRendering();
}

/** Renders the plan, normalises it, and returns the buffer the encoder muxes. */
export async function renderAudioMix(
  plan: AudioMixPlan,
  assets: TimelineAudioAssets,
  signal?: AbortSignal,
): Promise<RenderedAudioMix> {
  signal?.throwIfAborted();
  const buffer = await renderPlan(plan, assets);
  signal?.throwIfAborted();
  const normalized = await normalizedOf(buffer, signal);
  writeChannels(buffer, normalized.channels);
  return {
    buffer,
    loudness: normalized.loudness,
    normalizationGainDb: normalized.gainDb,
    limiterReductionDb: normalized.limiterReductionDb,
    limitedBy: normalized.limitedBy,
  };
}
