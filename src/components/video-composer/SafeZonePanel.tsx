'use client';

/**
 * ADR-957 §3.16 · ADR-956 §4.2 — the safe-zone controls of the preview: on/off, ONE platform at a time (Adobe
 * Express / DaVinci Resolve), each with its number of issues, and the issues themselves as text: «“Sea view” under
 * the TikTok UI, 0:04–0:06». A click goes to the first frame of the issue, where the overlay outlines the layer.
 *
 * The list IS the accessible form of the overlay (which is `aria-hidden`).
 *
 * @module components/video-composer/SafeZonePanel
 */

import { useId } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { SegmentedControl, SegmentedControlItem } from '@/components/ui/segmented-control';
import { Switch } from '@/components/ui/switch';
import type { SafeZones } from '@/hooks/media/useSafeZones';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { formatMediaClock } from '@/lib/media/media-clock';
import type { SafeZoneIssue, TimelineLayer, VideoTimeline } from '@/lib/media/video-composer';
import type { VideoPlatformId } from '@/config/video-platform-specs';

export interface SafeZonePanelProps {
  readonly timeline: VideoTimeline;
  readonly zones: SafeZones;
  readonly fps: number;
  readonly onSeekFrame: (frame: number) => void;
}

export function SafeZonePanel({ timeline, zones, fps, onSeekFrame }: SafeZonePanelProps) {
  const { t } = useTranslation('files-media');
  const switchId = useId();
  const titleId = useId();

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3 rounded-lg border p-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={titleId} className="m-0 text-base font-semibold">
          {t('media.safeZones.title')}
        </h2>
        <span className="flex items-center gap-2">
          <Switch
            id={switchId}
            checked={zones.enabled}
            onCheckedChange={zones.setEnabled}
            disabled={zones.platform === null}
          />
          <Label htmlFor={switchId}>{t('media.safeZones.show')}</Label>
        </span>
      </header>
      {zones.platform === null ? (
        <p className="m-0 text-sm text-muted-foreground">{t('media.safeZones.notApplicable')}</p>
      ) : (
        <>
          <PlatformPicker zones={zones} selected={zones.platform} />
          <IssueList timeline={timeline} issues={zones.issues} fps={fps} onSeekFrame={onSeekFrame} />
        </>
      )}
    </section>
  );
}

function PlatformPicker({ zones, selected }: { readonly zones: SafeZones; readonly selected: VideoPlatformId }) {
  const { t } = useTranslation('files-media');
  return (
    <SegmentedControl value={selected} onValueChange={zones.setPlatform} aria-label={t('media.safeZones.platform')}>
      {zones.platforms.map((id) => {
        const count = zones.issueCount(id);
        return (
          <SegmentedControlItem
            key={id}
            value={id}
            aria-label={t('media.safeZones.platformWithIssues', { platform: t(`media.safeZones.platforms.${id}`), count })}
          >
            {t(`media.safeZones.platforms.${id}`)}
            <Badge variant={count > 0 ? 'warning' : 'muted'} className="ml-2">
              {count}
            </Badge>
          </SegmentedControlItem>
        );
      })}
    </SegmentedControl>
  );
}

interface IssueListProps {
  readonly timeline: VideoTimeline;
  readonly issues: readonly SafeZoneIssue[];
  readonly fps: number;
  readonly onSeekFrame: (frame: number) => void;
}

function IssueList({ timeline, issues, fps, onSeekFrame }: IssueListProps) {
  const { t } = useTranslation('files-media');
  const kindName = (kind: TimelineLayer['kind']) => t(`media.safeZones.layerKinds.${kind}`);
  if (issues.length === 0) return <p className="m-0 text-sm text-muted-foreground">{t('media.safeZones.clear')}</p>;
  return (
    <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label={t('media.safeZones.issues')}>
      {issues.map((issue) => (
        <li key={`${issue.chapterIndex}:${issue.sceneIndex}:${issue.layerId}:${issue.fromSec}`}>
          <Button
            variant="ghost"
            size="sm"
            className="h-auto w-full justify-start whitespace-normal text-left"
            onClick={() => onSeekFrame(Math.round(issue.fromSec * fps))}
          >
            {t('media.safeZones.issue', {
              layer: layerName(timeline, issue, kindName),
              from: formatMediaClock(issue.fromSec),
              to: formatMediaClock(issue.toSec),
            })}
          </Button>
        </li>
      ))}
    </ul>
  );
}

/** A human name for the layer: its own text (first line) for a caption, its kind otherwise. */
function layerName(
  timeline: VideoTimeline,
  issue: SafeZoneIssue,
  kindName: (kind: TimelineLayer['kind']) => string,
): string {
  const layer = timeline.chapters[issue.chapterIndex]?.scenes[issue.sceneIndex]?.layers.find((l) => l.id === issue.layerId);
  if (!layer) return issue.layerId;
  if (layer.kind === 'text') return layer.text.split('\n')[0];
  return kindName(layer.kind);
}
