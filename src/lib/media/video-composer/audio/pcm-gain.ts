/**
 * ADR-957 §3.19 — the ONE way the audio pipeline scales PCM channels: a NEW array per channel, the input is never
 * written. A constant gain and a per-sample gain curve (the true-peak limiter) are the same call.
 *
 * @module lib/media/video-composer/audio/pcm-gain
 */

/** Gain per sample: a constant, or a function of the sample index. */
export type PcmGain = number | ((sampleIndex: number) => number);

export function scaleChannels(channels: readonly Float32Array[], gain: PcmGain): Float32Array[] {
  const at = typeof gain === 'number' ? () => gain : gain;
  return channels.map((channel) => {
    const out = new Float32Array(channel.length);
    for (let n = 0; n < channel.length; n++) out[n] = channel[n] * at(n);
    return out;
  });
}
