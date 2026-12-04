'use client';

/**
 * ADR-957 §3.18 · ADR-956 Δ36 — the ONE preflight list of the editor, for the platforms the safe-zone state offers
 * (`useSafeZones.platforms`: the vertical destinations whose rules apply to this timeline), so the «Zones» and
 * «Preflight» tabs can never judge different platforms. Every issue is a warning: the export is never blocked.
 *
 * Audio is not judged here yet (`videoPreflight` without `audio`): the sound joins with ADR-957 §3.19.
 *
 * @module hooks/media/useVideoPreflight
 */

import { useMemo } from 'react';

import type { VideoPlatformId } from '@/config/video-platform-specs';
import { videoPreflight, type VideoPreflightIssue, type VideoTimeline } from '@/lib/media/video-composer';

export function useVideoPreflight(
  timeline: VideoTimeline,
  platforms: readonly VideoPlatformId[],
): readonly VideoPreflightIssue[] {
  return useMemo(() => videoPreflight({ timeline, platforms }), [timeline, platforms]);
}
