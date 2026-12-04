'use client';

/**
 * ADR-957 §3.18 — the «Subtitles» tab of the editor: show/hide the captions in the PREVIEW (the MP4 keeps them) and
 * download them as sidecar files, SRT and VTT, both from the one cue list (`useCaptionTrack`).
 *
 * @module components/video-composer/CaptionsPanel
 */

import { useId } from 'react';
import { Download } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import type { CaptionTrack } from '@/hooks/media/useCaptionTrack';
import { useTranslation } from '@/i18n/hooks/useTranslation';

export interface CaptionsPanelProps {
  readonly captions: CaptionTrack;
}

export function CaptionsPanel({ captions }: CaptionsPanelProps) {
  const { t } = useTranslation('files-media');
  const switchId = useId();
  const titleId = useId();
  const hintId = useId();
  const empty = captions.cues.length === 0;

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3 rounded-lg border p-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={titleId} className="m-0 text-base font-semibold">{t('media.subtitles.title')}</h2>
        <span className="flex items-center gap-2">
          <Switch id={switchId} checked={captions.visible} onCheckedChange={captions.setVisible} disabled={empty}
            aria-describedby={hintId} />
          <Label htmlFor={switchId}>{t('media.subtitles.show')}</Label>
        </span>
      </header>
      <p id={hintId} className="m-0 text-sm text-muted-foreground">{t('media.subtitles.showHint')}</p>
      <p className="m-0 text-sm">{t('media.subtitles.count', { count: captions.cues.length })}</p>
      <section aria-label={t('media.subtitles.files')} className="flex flex-col gap-2">
        <p className="m-0 text-sm text-muted-foreground">{t('media.subtitles.filesHint')}</p>
        <span className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={empty} onClick={() => captions.download('srt')}>
            <Download aria-hidden="true" className="mr-2 h-4 w-4" />
            {t('media.subtitles.downloadSrt')}
          </Button>
          <Button size="sm" variant="outline" disabled={empty} onClick={() => captions.download('vtt')}>
            <Download aria-hidden="true" className="mr-2 h-4 w-4" />
            {t('media.subtitles.downloadVtt')}
          </Button>
        </span>
      </section>
    </section>
  );
}
