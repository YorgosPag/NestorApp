'use client';

/**
 * ADR-957 §3.18 · ADR-956 Δ36 — the «Preflight» tab of the editor: the ONE list of `videoPreflight`, grouped
 * (platform limits · safe zones · subtitles · audio), every item a WARNING — the export is never blocked. An item that
 * points at a moment of the video is a button that goes to its frame; a whole-video finding is plain text.
 *
 * @module components/video-composer/PreflightPanel
 */

import { useId, useMemo } from 'react';
import { TriangleAlert } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import type { VideoPreflightIssue, VideoTimeline } from '@/lib/media/video-composer';
import {
  PREFLIGHT_GROUPS,
  preflightIssueView,
  type PreflightGroup,
  type PreflightIssueView,
} from './preflight-issue-text';

export interface PreflightPanelProps {
  readonly timeline: VideoTimeline;
  readonly issues: readonly VideoPreflightIssue[];
  readonly fps: number;
  readonly onSeekFrame: (frame: number) => void;
}

export function PreflightPanel({ timeline, issues, fps, onSeekFrame }: PreflightPanelProps) {
  const { t, i18n } = useTranslation('files-media');
  const titleId = useId();
  const language = i18n.language;
  const views = useMemo(
    () => issues.map((issue) => preflightIssueView(issue, { t: (key, params) => t(key, params), language, timeline })),
    [issues, t, language, timeline],
  );

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3 rounded-lg border p-4">
      <h2 id={titleId} className="m-0 text-base font-semibold">{t('media.preflight.title')}</h2>
      <p className="m-0 text-sm text-muted-foreground">{t('media.preflight.hint')}</p>
      {views.length === 0 ? (
        <p className="m-0 text-sm">{t('media.preflight.clear')}</p>
      ) : (
        <section aria-label={t('media.preflight.listLabel')} className="flex flex-col gap-3">
          {PREFLIGHT_GROUPS.map((group) => (
            <IssueGroup key={group} group={group} views={views.filter((v) => v.group === group)}
              onSeek={(atSec) => onSeekFrame(Math.round(atSec * fps))} />
          ))}
        </section>
      )}
    </section>
  );
}

interface IssueGroupProps {
  readonly group: PreflightGroup;
  readonly views: readonly PreflightIssueView[];
  readonly onSeek: (atSec: number) => void;
}

function IssueGroup({ group, views, onSeek }: IssueGroupProps) {
  const { t } = useTranslation('files-media');
  const headingId = useId();
  if (views.length === 0) return null;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-1">
      <h3 id={headingId} className="m-0 text-sm font-medium">{t(`media.preflight.groups.${group}`)}</h3>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {views.map((view, index) => (
          <li key={`${group}:${index}`}>
            <IssueItem view={view} onSeek={onSeek} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function IssueItem({ view, onSeek }: { readonly view: PreflightIssueView; readonly onSeek: (atSec: number) => void }) {
  const icon = <TriangleAlert aria-hidden="true" className="mr-2 mt-0.5 h-4 w-4 shrink-0 text-warning" />;
  const { atSec } = view;
  if (atSec === null) {
    return <p className="m-0 flex items-start px-3 py-1.5 text-sm">{icon}{view.text}</p>;
  }
  return (
    <Button variant="ghost" size="sm" className="h-auto w-full items-start justify-start whitespace-normal text-left"
      onClick={() => onSeek(atSec)}>
      {icon}{view.text}
    </Button>
  );
}
