'use client';

/**
 * ADR-957 Δ49 — the creator credit a track's licence requires, as text to paste under the video (post description), with ONE
 * copy action. Shown in the «Ήχος» panel (with «required / not required») and in the export panel (only when required).
 * Never inside the frame. The line is i18n (`media.audio.credit.line`), the facts come from `musicCredit` (registry).
 *
 * @module components/video-composer/MusicCreditNote
 */

import { Check, Copy } from 'lucide-react';

import { Button } from '@/components/ui/button';
import type { MusicAsset } from '@/config/music-assets';
import { licenseLabel, musicCredit } from '@/config/music-credit';
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard';
import { useTranslation } from '@/i18n/hooks/useTranslation';

export interface MusicCreditNoteProps {
  readonly track: MusicAsset;
  /** `true` (the «Ήχος» panel): say «not required» when the licence asks for nothing. `false` (export): say nothing. */
  readonly explainWhenFree?: boolean;
}

export function MusicCreditNote({ track, explainWhenFree = false }: MusicCreditNoteProps) {
  const { t } = useTranslation('files-media');
  const { copy, copied } = useCopyToClipboard();
  const credit = musicCredit(track);
  if (!credit) {
    if (!explainWhenFree) return null;
    return <p className="m-0 text-muted-foreground">{t('media.audio.credit.notRequired', { license: licenseLabel(track.spdx) })}</p>;
  }
  const line = t('media.audio.credit.line', { ...credit });
  return (
    <figure className="m-0 flex flex-col gap-1.5">
      <figcaption className="font-medium">{t('media.audio.credit.required')}</figcaption>
      <blockquote className="m-0 select-all rounded border bg-muted/40 p-2 text-xs">{line}</blockquote>
      <Button variant="outline" size="sm" className="self-start" onClick={() => void copy(line)}>
        {copied ? <Check aria-hidden="true" className="mr-2 h-4 w-4" /> : <Copy aria-hidden="true" className="mr-2 h-4 w-4" />}
        {t(copied ? 'media.audio.credit.copied' : 'media.audio.credit.copy')}
      </Button>
      <p className="sr-only" role="status">{copied ? t('media.audio.credit.copied') : ''}</p>
    </figure>
  );
}
