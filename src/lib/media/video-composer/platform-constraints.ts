/**
 * ADR-957 §3.12 · ADR-956 Δ36 — «will each chosen platform ACCEPT this video?», asked BEFORE minutes of render.
 *
 * Duration, frame rate and bitrate come from the timeline; size from the SHARED estimator
 * (`estimateEncodedBytes`, the same margin the project ceiling uses); the codec only once it is known (it is
 * detected at the real geometry just before encoding). Limits come from `VIDEO_PLATFORM_SPECS` only.
 *
 * Pure. Warnings (Δ36): the video is still produced — a platform may change its limit before we do.
 *
 * @module lib/media/video-composer/platform-constraints
 */

import { VIDEO_PLATFORM_SPECS, type VideoPlatformId, type VideoPlatformSpec } from '@/config/video-platform-specs';
import { estimateEncodedBytes, type EncodableVideoCodec } from '@/lib/media/video-encoding';
import { outputBitrate } from './output-bitrate';
import { timelineDurationSec, timelineFrameCount, timelineGeometry } from './timeline-timing';
import type { VideoTimeline } from './timeline-types';

export type PlatformConstraintCode =
  | 'too-short'
  | 'too-long'
  | 'too-large'
  | 'bitrate-too-high'
  | 'fps-out-of-range'
  | 'codec-not-accepted';

export interface PlatformConstraintIssue {
  readonly platform: VideoPlatformId;
  readonly code: PlatformConstraintCode;
  /** What the video has (seconds · bytes · bits/s · fps · codec id). */
  readonly actual: number | string;
  /** What the platform allows (the violated bound, or the accepted codec list joined by `,`). */
  readonly limit: number | string;
}

/** The facts of the video that the limits are compared with. */
export interface VideoFacts {
  readonly durationSec: number;
  readonly estimatedBytes: number;
  readonly bitrate: number;
  readonly fps: number;
  readonly codec?: EncodableVideoCodec;
}

export function timelineVideoFacts(timeline: VideoTimeline, codec?: EncodableVideoCodec): VideoFacts {
  const geometry = timelineGeometry(timeline);
  const bitrate = outputBitrate(geometry);
  const frameCount = timelineFrameCount(timeline);
  return {
    durationSec: timelineDurationSec(timeline),
    estimatedBytes: estimateEncodedBytes({ frameCount, fps: geometry.fps, bitrate }),
    bitrate,
    fps: geometry.fps,
    codec,
  };
}

type Check = (spec: VideoPlatformSpec, v: VideoFacts) => Omit<PlatformConstraintIssue, 'platform'> | null;

const CHECKS: readonly Check[] = [
  (s, v) => (s.minDurationSec !== undefined && v.durationSec < s.minDurationSec
    ? { code: 'too-short', actual: v.durationSec, limit: s.minDurationSec } : null),
  (s, v) => (s.maxDurationSec !== undefined && v.durationSec > s.maxDurationSec
    ? { code: 'too-long', actual: v.durationSec, limit: s.maxDurationSec } : null),
  (s, v) => (s.maxBytes !== undefined && v.estimatedBytes > s.maxBytes
    ? { code: 'too-large', actual: v.estimatedBytes, limit: s.maxBytes } : null),
  (s, v) => (s.maxBitrate !== undefined && v.bitrate > s.maxBitrate
    ? { code: 'bitrate-too-high', actual: v.bitrate, limit: s.maxBitrate } : null),
  (s, v) => (s.fpsRange && (v.fps < s.fpsRange.min || v.fps > s.fpsRange.max)
    ? { code: 'fps-out-of-range', actual: v.fps, limit: v.fps < s.fpsRange.min ? s.fpsRange.min : s.fpsRange.max } : null),
  (s, v) => (s.acceptedCodecs && v.codec && !s.acceptedCodecs.some((c) => c === v.codec)
    ? { code: 'codec-not-accepted', actual: v.codec, limit: s.acceptedCodecs.join(',') } : null),
];

/** Every limit of every chosen platform that this video breaks. Empty ⇒ accepted everywhere (as far as we know). */
export function platformConstraintIssues(
  facts: VideoFacts,
  platforms: readonly VideoPlatformId[],
): readonly PlatformConstraintIssue[] {
  const issues: PlatformConstraintIssue[] = [];
  for (const platform of platforms) {
    const spec: VideoPlatformSpec = VIDEO_PLATFORM_SPECS[platform];
    for (const check of CHECKS) {
      const issue = check(spec, facts);
      if (issue) issues.push({ platform, ...issue });
    }
  }
  return issues;
}
