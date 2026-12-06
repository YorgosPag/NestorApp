'use client';

/**
 * ADR-957 §3.18 · ADR-956 Δ36 — the ONE preflight list of the editor, for the platforms the safe-zone state offers
 * (`useSafeZones.platforms`: the vertical destinations whose rules apply to this timeline), so the «Zones» and
 * «Preflight» tabs can never judge different platforms. Every issue is a warning: the export is never blocked.
 *
 * Audio (§3.19): the editor's mix report (`audioReportOf`); absent ⇒ not judged yet. Pass a STABLE object (memoised
 * by the caller), or the list is rebuilt every render.
 *
 * Codec: the one this browser will encode with (`useEncodableVideoCodec`); absent ⇒ not judged yet.
 *
 * Text contrast (§3.18): one measurement per text layer (`useTextContrastProbe`); absent ⇒ not judged yet.
 *
 * Fonts (§3.26 · §3.27): what `useTimelineFonts` could not load; absent ⇒ not judged yet.
 *
 * Recipe (§3.31): the stored edits that did not bind (`useEditorRecipe`); absent ⇒ none.
 *
 * @module hooks/media/useVideoPreflight
 */

import { useMemo } from 'react';

import type { VideoPlatformId } from '@/config/video-platform-specs';
import type { EncodableVideoCodec } from '@/lib/media/video-encoding';
import {
  videoPreflight,
  type StaleRecipeEdit,
  type TextContrastMeasurement,
  type TimelineAudioReport,
  type TimelineFontReport,
  type VideoPreflightIssue,
  type VideoTimeline,
} from '@/lib/media/video-composer';

export function useVideoPreflight(
  timeline: VideoTimeline,
  platforms: readonly VideoPlatformId[],
  audio?: TimelineAudioReport,
  codec?: EncodableVideoCodec,
  contrast?: readonly TextContrastMeasurement[],
  fonts?: TimelineFontReport,
  stale?: readonly StaleRecipeEdit[],
): readonly VideoPreflightIssue[] {
  return useMemo(
    () => videoPreflight({ timeline, platforms, audio, codec, contrast, fonts, stale }),
    [timeline, platforms, audio, codec, contrast, fonts, stale],
  );
}
