'use client';

/**
 * ADR-957 §3.16 · ADR-956 §4.2 — the safe-zone state of a timeline preview.
 *
 * Like Adobe Express / DaVinci Resolve: ONE platform at a time, on/off, shown only in the editor (never in the MP4).
 * Beyond them: every platform's issues are computed up front (`safeZoneIssues`, the composer's own answer), so the
 * picker can show a count per platform and the panel can list «layer X under TikTok's UI, 4.2″–6.0″».
 *
 * Only platforms whose zone applies to the timeline's aspect are offered (`safeZoneApplies`): a 9:16 zone on a
 * 16:9 video would be a false warning.
 *
 * @module hooks/media/useSafeZones
 */

import { useMemo, useState } from 'react';

import { VIDEO_PLATFORM_IDS, VIDEO_PLATFORM_SPECS, type VideoPlatformId } from '@/config/video-platform-specs';
import { safeZoneApplies, safeZoneIssues, type SafeZoneIssue, type VideoTimeline } from '@/lib/media/video-composer';

export interface SafeZones {
  /** Platforms whose zone applies to this timeline, in registry order. Empty ⇒ nothing to show. */
  readonly platforms: readonly VideoPlatformId[];
  readonly enabled: boolean;
  readonly setEnabled: (enabled: boolean) => void;
  /** The platform on screen; `null` only when `platforms` is empty. */
  readonly platform: VideoPlatformId | null;
  readonly setPlatform: (platform: VideoPlatformId) => void;
  /** Issues of the platform on screen, by start time. */
  readonly issues: readonly SafeZoneIssue[];
  readonly issueCount: (platform: VideoPlatformId) => number;
}

function groupByPlatform(issues: readonly SafeZoneIssue[]): ReadonlyMap<VideoPlatformId, readonly SafeZoneIssue[]> {
  const grouped = new Map<VideoPlatformId, SafeZoneIssue[]>();
  for (const issue of issues) {
    const list = grouped.get(issue.platform) ?? [];
    list.push(issue);
    grouped.set(issue.platform, list);
  }
  return grouped;
}

export function useSafeZones(timeline: VideoTimeline): SafeZones {
  const platforms = useMemo(
    () => VIDEO_PLATFORM_IDS.filter((id) => safeZoneApplies(VIDEO_PLATFORM_SPECS[id].safeZone, timeline)),
    [timeline],
  );
  const byPlatform = useMemo(() => groupByPlatform(safeZoneIssues(timeline, platforms)), [timeline, platforms]);
  const [enabled, setEnabled] = useState(false);
  const [chosen, setPlatform] = useState<VideoPlatformId | null>(null);
  // A choice that no longer applies (the timeline changed aspect) falls back to the first one that does.
  const platform = chosen !== null && platforms.includes(chosen) ? chosen : (platforms[0] ?? null);

  return {
    platforms,
    enabled: enabled && platform !== null,
    setEnabled,
    platform,
    setPlatform,
    issues: platform === null ? [] : (byPlatform.get(platform) ?? []),
    issueCount: (id) => byPlatform.get(id)?.length ?? 0,
  };
}
