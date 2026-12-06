/**
 * ADR-957 §3.19 — the ONE way the audio pipeline scales PCM channels: a NEW array per channel, the input is never
 * written. A constant gain and a per-sample gain curve (the true-peak limiter) are the same call.
 *
 * @module lib/media/video-composer/audio/pcm-gain
 */

/** Gain per sample: a constant, or a function of the sample index. */
export type PcmGain = number | ((sampleIndex: number) => number);

/**
 * The buffers behind `channels`, each ONCE — the `transfer` list of a Worker message (ADR-957 §3.19). A buffer listed
 * twice makes `postMessage` throw `DataCloneError`, so a shared one is named once.
 */
export function channelBuffersOf(channels: readonly Float32Array[]): ArrayBuffer[] {
  return [...new Set(channels.map((channel) => channel.buffer as ArrayBuffer))];
}

export function scaleChannels(channels: readonly Float32Array[], gain: PcmGain): Float32Array[] {
  const at = typeof gain === 'number' ? () => gain : gain;
  return channels.map((channel) => {
    const out = new Float32Array(channel.length);
    for (let n = 0; n < channel.length; n++) out[n] = channel[n] * at(n);
    return out;
  });
}
