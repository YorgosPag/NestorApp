/**
 * ADR-957 §3.19 · Δ36 — the audio checks of the ONE preflight (`videoPreflight`, which joins these kinds into
 * `VideoPreflightIssue`). Warnings only. Pure.
 *
 * - `audio-dropped`: the mix exists but this browser cannot encode AAC ⇒ the video has no sound. `platforms` lists
 *   the chosen destinations whose OWN page requires AAC (`VIDEO_PLATFORM_SPECS[id].audio`).
 * - `audio-format`: our output format does not meet a destination's stated audio requirement. Impossible with the
 *   current `AUDIO_ENCODING` (AAC 48 kHz stereo 128 kbps) — the check exists so a future change of either side
 *   cannot pass silently.
 * - `loudness-off-target` / `true-peak-over`: after normalisation (gain, then the true-peak limiter) the mix is
 *   still away from −14 LUFS or above −1 dBTP. `limitedBy: 'true-peak'` ⇒ the mix is quieter ON PURPOSE: reaching
 *   the target would need more than `AUDIO_MIX.limiter.maxReductionDb` of limiting (it would pump) — information to
 *   present as such, not a fault.
 *
 * @module lib/media/video-composer/preflight/audio-preflight
 */

import { AUDIO_ENCODING, AUDIO_MIX } from '@/config/media-constants';
import { VIDEO_PLATFORM_SPECS, type PlatformAudioSpec, type VideoPlatformId } from '@/config/video-platform-specs';
import type { LoudnessLimit } from '../audio/normalize-loudness';
import type { TimelineAudioReport } from '../audio/prepare-timeline-audio';

/** The audio format we emit, as a platform judges it. */
export interface AudioOutputFacts {
  readonly codec: string;
  readonly sampleRate: number;
  readonly numberOfChannels: number;
  readonly bitrate: number;
}

export type AudioFormatViolation = 'codec' | 'sample-rate' | 'channels' | 'bitrate';

export type AudioPreflightIssue =
  | { readonly kind: 'audio-dropped'; readonly reason: 'aac-unavailable'; readonly platforms: readonly VideoPlatformId[] }
  | { readonly kind: 'audio-format'; readonly platform: VideoPlatformId; readonly violations: readonly AudioFormatViolation[] }
  | {
      readonly kind: 'loudness-off-target';
      readonly integratedLufs: number;
      readonly targetLufs: number;
      /** Present ⇒ quieter on purpose (the peaks), not a fault. */
      readonly limitedBy?: LoudnessLimit;
    }
  | { readonly kind: 'true-peak-over'; readonly truePeakDbtp: number; readonly ceilingDbtp: number };

function platformAudio(id: VideoPlatformId): PlatformAudioSpec | undefined {
  const spec: { readonly audio?: PlatformAudioSpec } = VIDEO_PLATFORM_SPECS[id];
  return spec.audio;
}

/** Which of `spec`'s stated requirements `facts` breaks. Empty ⇒ compliant. */
export function audioFormatViolations(facts: AudioOutputFacts, spec: PlatformAudioSpec): readonly AudioFormatViolation[] {
  const violations: AudioFormatViolation[] = [];
  if (!spec.acceptedCodecs.some((codec) => codec === facts.codec)) violations.push('codec');
  const rateTooHigh = spec.maxSampleRate !== undefined && facts.sampleRate > spec.maxSampleRate;
  const rateWrong = spec.sampleRate !== undefined && facts.sampleRate !== spec.sampleRate;
  if (rateTooHigh || rateWrong) violations.push('sample-rate');
  const tooFew = spec.minChannels !== undefined && facts.numberOfChannels < spec.minChannels;
  const tooMany = spec.maxChannels !== undefined && facts.numberOfChannels > spec.maxChannels;
  if (tooFew || tooMany) violations.push('channels');
  if (spec.minBitrate !== undefined && facts.bitrate < spec.minBitrate) violations.push('bitrate');
  return violations;
}

function formatIssues(platforms: readonly VideoPlatformId[]): AudioPreflightIssue[] {
  return platforms.flatMap((platform): AudioPreflightIssue[] => {
    const spec = platformAudio(platform);
    const violations = spec ? audioFormatViolations(AUDIO_ENCODING, spec) : [];
    return violations.length > 0 ? [{ kind: 'audio-format', platform, violations }] : [];
  });
}

function loudnessIssues(report: Extract<TimelineAudioReport, { status: 'included' }>): AudioPreflightIssue[] {
  const { integratedLufs, truePeakDbtp } = report.loudness;
  const issues: AudioPreflightIssue[] = [];
  if (Number.isFinite(integratedLufs) && Math.abs(integratedLufs - AUDIO_MIX.targetLufs) > AUDIO_MIX.loudnessToleranceLu) {
    // Only "too quiet" can be on purpose: a limiter never makes a mix LOUDER than the target.
    const limitedBy = integratedLufs < AUDIO_MIX.targetLufs ? report.limitedBy : null;
    issues.push({
      kind: 'loudness-off-target',
      integratedLufs,
      targetLufs: AUDIO_MIX.targetLufs,
      ...(limitedBy ? { limitedBy } : {}),
    });
  }
  if (truePeakDbtp > AUDIO_MIX.truePeakCeilingDbtp + 1e-6) {
    issues.push({ kind: 'true-peak-over', truePeakDbtp, ceilingDbtp: AUDIO_MIX.truePeakCeilingDbtp });
  }
  return issues;
}

/** Audio warnings for a composed video and the chosen destinations. */
export function audioPreflightIssues(
  report: TimelineAudioReport,
  platforms: readonly VideoPlatformId[],
): readonly AudioPreflightIssue[] {
  if (report.status === 'none') return [];
  if (report.status === 'dropped') {
    const requiringAac = platforms.filter((id) => platformAudio(id)?.acceptedCodecs.includes('aac'));
    return [{ kind: 'audio-dropped', reason: report.reason, platforms: requiringAac }];
  }
  return [...formatIssues(platforms), ...loudnessIssues(report)];
}
