'use client';

/**
 * ADR-957 §3.13 / §3.20 — the reference reel in the language of the screen: its texts come from the locales
 * (`files-media:media.referenceReel.*`) — the composer never translates. ONE place builds it, for the provider's
 * editor page (`VideoPreviewPageContent`) and the layout harness of CHECK 3.119, which also needs it in 16:9.
 *
 * @module hooks/media/useReferenceReelTimeline
 */

import { useMemo } from 'react';

import { useTranslation } from '@/i18n/hooks/useTranslation';
import { referenceReelTimeline, type VideoOutputProfileId, type VideoTimeline } from '@/lib/media/video-composer';

/** `profile` absent ⇒ the reel's own (`reel`, 9:16). Another profile re-frames the same scenes (layers are relative). */
export function useReferenceReelTimeline(profile?: VideoOutputProfileId): VideoTimeline {
  const { t } = useTranslation('files-media');
  return useMemo(() => {
    const timeline = referenceReelTimeline({
      chapterExterior: t('media.referenceReel.chapterExterior'),
      chapterDetails: t('media.referenceReel.chapterDetails'),
      caption1: t('media.referenceReel.caption1'),
      caption2: t('media.referenceReel.caption2'),
      caption3: t('media.referenceReel.caption3'),
      caption4: t('media.referenceReel.caption4'),
      caption5: t('media.referenceReel.caption5'),
      caption6: t('media.referenceReel.caption6'),
    });
    return profile === undefined ? timeline : { ...timeline, profile };
  }, [t, profile]);
}
