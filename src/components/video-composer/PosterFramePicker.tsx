'use client';

/**
 * ADR-957 §3.16 · ADR-956 §4.2 — choosing the cover of the video (the image people see before they press play).
 *
 * - Three suggestions, like YouTube Shorts on desktop — but picked from frames where every layer is AT REST, then
 *   bright before dark, sharper first (`usePosterFrame`). The best one is the cover until the human picks another.
 * - «Use this frame»: any frame, frame-exact, from the player itself (the scrubber, J/K/L, ←/→) — like the mobile
 *   apps' scrub-to-pick, without a second scrubber.
 * - A dark cover is allowed but flagged (the rule of the uploaded-video cover, `isDarkFrame`).
 * - Download = the full cover, painted by THE renderer, as WebP (`triggerExportDownload`).
 *
 * Images are object URLs of blobs made in the browser ⇒ a plain `<img>` (next/image cannot optimise a `blob:` URL).
 *
 * @module components/video-composer/PosterFramePicker
 */

import { AlertTriangle, Download, ImagePlus } from 'lucide-react';
import { useId } from 'react';

import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import type { CoverChoice, PosterFrame } from '@/hooks/media/usePosterFrame';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { formatMediaClock } from '@/lib/media/media-clock';
import { cn } from '@/lib/utils';

export interface PosterFramePickerProps {
  readonly poster: PosterFrame;
  /** The frame on screen in the player. */
  readonly currentFrame: number;
  readonly fps: number;
  readonly onSeekFrame: (frame: number) => void;
  /** Download name, extension included. */
  readonly fileName: string;
}

export function PosterFramePicker({ poster, currentFrame, fps, onSeekFrame, fileName }: PosterFramePickerProps) {
  const { t } = useTranslation('files-media');
  const titleId = useId();
  const { cover } = poster;

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3 rounded-lg border p-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={titleId} className="m-0 text-base font-semibold">
          {t('media.poster.title')}
        </h2>
        <span className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => void poster.choose(currentFrame)}>
            <ImagePlus aria-hidden="true" className="mr-2 h-4 w-4" />
            {t('media.poster.useCurrent')}
          </Button>
          <Button size="sm" disabled={cover === null} onClick={() => void poster.download(fileName)}>
            <Download aria-hidden="true" className="mr-2 h-4 w-4" />
            {t('media.poster.download')}
          </Button>
        </span>
      </header>
      {/* Layout only (cover beside suggestions): no heading of its own, so not a section. */}
      <div className="flex flex-wrap items-start gap-4">
        {cover && <CoverFigure cover={cover} fps={fps} />}
        <Suggestions poster={poster} fps={fps} onSeekFrame={onSeekFrame} />
      </div>
    </section>
  );
}

function CoverFigure({ cover, fps }: { readonly cover: CoverChoice; readonly fps: number }) {
  const { t } = useTranslation('files-media');
  const at = formatMediaClock(cover.frame / fps);
  return (
    <figure className="m-0 flex flex-col gap-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={cover.url} alt={t('media.poster.coverAlt', { time: at })} className="h-48 w-auto rounded-md shadow-sm" />
      <figcaption className="text-xs text-muted-foreground">{t('media.poster.coverCaption', { time: at, frame: cover.frame })}</figcaption>
      {cover.dark && (
        <p role="status" className="m-0 flex items-center gap-2 text-xs text-destructive">
          <AlertTriangle aria-hidden="true" className="h-4 w-4" />
          {t('media.poster.darkWarning')}
        </p>
      )}
    </figure>
  );
}

interface SuggestionsProps {
  readonly poster: PosterFrame;
  readonly fps: number;
  readonly onSeekFrame: (frame: number) => void;
}

function Suggestions({ poster, fps, onSeekFrame }: SuggestionsProps) {
  const { t } = useTranslation('files-media');
  if (poster.status === 'scoring') {
    return (
      <p role="status" className="m-0 flex items-center gap-2 text-sm text-muted-foreground">
        <Spinner size="small" color="inherit" />
        {t('media.poster.scoring')}
      </p>
    );
  }
  if (poster.status === 'failed') return <p className="m-0 text-sm text-muted-foreground">{t('media.poster.failed')}</p>;
  return (
    <ul className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label={t('media.poster.suggestions')}>
      {poster.suggestions.map((choice, index) => {
        const selected = poster.cover?.frame === choice.frame;
        const label = t('media.poster.suggestion', { index: index + 1, time: formatMediaClock(choice.frame / fps) });
        return (
          <li key={choice.frame}>
            <button
              type="button"
              aria-pressed={selected}
              aria-label={label}
              onClick={() => {
                void poster.choose(choice.frame);
                onSeekFrame(choice.frame);
              }}
              className={cn(
                'rounded-md p-0.5 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                selected ? 'ring-2 ring-ring' : 'ring-1 ring-border hover:ring-muted-foreground',
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={choice.url} alt="" className="block h-28 w-auto rounded-sm" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
