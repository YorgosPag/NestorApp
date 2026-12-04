'use client';

/**
 * ADR-957 · preview player — the transport bar: to start · one frame back · play/pause · one frame forward · to end,
 * then the clock (viewer `m:ss`, `formatMediaClock`) and the frame counter an editor needs.
 *
 * Every button is an `IconButton`: ONE string is both its accessible name and its tooltip (WCAG 4.1.2), and the
 * tooltip carries the shortcut, as YouTube and Premiere do («Αναπαραγωγή (Space)»). Fully controlled — the state
 * lives in `useTimelinePlayback`.
 *
 * @module components/video-composer/TimelinePlayerControls
 */

import { Pause, Play, SkipBack, SkipForward, StepBack, StepForward } from 'lucide-react';

import { IconButton } from '@/components/ui/icon-button';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { formatMediaClock } from '@/lib/media/media-clock';
import type { PlaybackRate } from '@/lib/media/video-composer';

export interface TimelinePlayerControlsProps {
  readonly frame: number;
  readonly frameCount: number;
  readonly fps: number;
  readonly rate: PlaybackRate | null;
  readonly onToggle: () => void;
  readonly onStep: (frames: number) => void;
  readonly onSeekEdge: (to: 'start' | 'end') => void;
}

const ICON_CLASS = 'h-4 w-4';

export function TimelinePlayerControls(props: TimelinePlayerControlsProps) {
  const { t } = useTranslation('files-media');
  const { frame, frameCount, fps, rate } = props;
  const playing = rate !== null;
  const durationSec = frameCount / fps;
  return (
    <footer className="flex flex-wrap items-center gap-2">
      <nav aria-label={t('media.timelinePlayer.transport')} className="flex items-center gap-1">
        <IconButton label={t('media.timelinePlayer.toStart')} onClick={() => props.onSeekEdge('start')}>
          <SkipBack aria-hidden className={ICON_CLASS} />
        </IconButton>
        <IconButton label={t('media.timelinePlayer.previousFrame')} onClick={() => props.onStep(-1)}>
          <StepBack aria-hidden className={ICON_CLASS} />
        </IconButton>
        <IconButton
          label={t(playing ? 'media.timelinePlayer.pauseShortcut' : 'media.timelinePlayer.playShortcut')}
          onClick={props.onToggle}
          size="icon"
        >
          {playing ? <Pause aria-hidden className={ICON_CLASS} /> : <Play aria-hidden className={ICON_CLASS} />}
        </IconButton>
        <IconButton label={t('media.timelinePlayer.nextFrame')} onClick={() => props.onStep(1)}>
          <StepForward aria-hidden className={ICON_CLASS} />
        </IconButton>
        <IconButton label={t('media.timelinePlayer.toEnd')} onClick={() => props.onSeekEdge('end')}>
          <SkipForward aria-hidden className={ICON_CLASS} />
        </IconButton>
      </nav>
      <output className="font-mono text-sm tabular-nums text-foreground">
        {t('media.timelinePlayer.clock', {
          time: formatMediaClock(frame / fps),
          duration: formatMediaClock(durationSec),
        })}
      </output>
      <output className="font-mono text-xs tabular-nums text-muted-foreground">
        {t('media.timelinePlayer.frameCounter', { frame: frame + 1, total: frameCount })}
      </output>
      {rate !== null && rate !== 1 && (
        <output className="font-mono text-xs tabular-nums text-muted-foreground">
          {t('media.timelinePlayer.rate', { rate })}
        </output>
      )}
    </footer>
  );
}
