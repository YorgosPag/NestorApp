'use client';

/**
 * =============================================================================
 * 🎬 ΠΡΟΕΠΙΣΚΟΠΗΣΗ ΒΙΝΤΕΟ — ΤΟ ΕΡΓΑΛΕΙΟ ΤΟΥ ΠΑΡΟΧΟΥ (ADR-957)
 * =============================================================================
 * Ο player του χρονολογίου πάνω στο δοκιμαστικό reel (`referenceReelTimeline`), μέχρι να υπάρξει το στούντιο βίντεο
 * του ADR-956 — απόφαση Giorgio 2026-12-03: σελίδα διαχειριστή μέσα στην εφαρμογή, όχι test harness.
 *
 * Τα κείμενα του reel έρχονται από τα locales (`files-media:media.referenceReel.*`): το βίντεο μιλά τη γλώσσα της
 * οθόνης, όπως θα μιλούν τα βίντεο των οντοτήτων (ο composer δεν μεταφράζει ποτέ).
 *
 * Player + εξαγωγή + ζώνες + εξώφυλλο + λωρίδα: ΕΝΑ συστατικό, το `TimelineStudioPreview` (ADR-957 §3.17) — ίδιο με
 * το Reel εταιρείας (ADR-956), όχι δεύτερη συναρμολόγηση. Εδώ χωρίς αυτόματη αναπαραγωγή: εργαλείο επεξεργασίας.
 *
 * 🔒 Η πρόσβαση φυλάσσεται από το `admin/layout.tsx` (`ADMIN_SECTION_ACCESS`)· η σελίδα δεν γράφει τίποτα.
 * @module components/admin/pages/VideoPreviewPageContent
 * @performance lazy-loaded via AdminRoutes (ADR-954)
 */

import { AlertTriangle, Clapperboard, RefreshCw } from 'lucide-react';
import { useMemo } from 'react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { TimelineStudioPreview } from '@/components/video-composer/TimelineStudioPreview';
import { useTimelineAssets } from '@/hooks/media/useTimelineAssets';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { REFERENCE_REEL_SOURCES, referenceReelTimeline } from '@/lib/media/video-composer';

const NS = 'files-media';
/** Όνομα αρχείου (όχι κείμενο UI): σταθερό, ASCII, ίδιο σε κάθε γλώσσα. */
const REFERENCE_REEL_FILE_NAME = 'reference-reel.mp4';
/** Το εξώφυλλο (ADR-957 §3.16): ίδια μορφή με το εξώφυλλο ανεβασμένου βίντεο (`VIDEO_POSTER_MIME` = WebP). */
const REFERENCE_REEL_COVER_FILE_NAME = 'reference-reel-cover.webp';

export function VideoPreviewPageContent() {
  const { t } = useTranslation(NS);
  const { state, reload } = useTimelineAssets(REFERENCE_REEL_SOURCES);
  const timeline = useMemo(
    () =>
      referenceReelTimeline({
        chapterExterior: t('media.referenceReel.chapterExterior'),
        chapterDetails: t('media.referenceReel.chapterDetails'),
        caption1: t('media.referenceReel.caption1'),
        caption2: t('media.referenceReel.caption2'),
        caption3: t('media.referenceReel.caption3'),
        caption4: t('media.referenceReel.caption4'),
        caption5: t('media.referenceReel.caption5'),
        caption6: t('media.referenceReel.caption6'),
      }),
    [t],
  );

  return (
    <section aria-labelledby="video-preview-title" className="container mx-auto flex max-w-4xl flex-col gap-6 px-4 py-8">
      <header className="flex flex-col gap-2">
        <h1 id="video-preview-title" className="m-0 flex items-center gap-3 text-2xl font-bold">
          <Clapperboard aria-hidden="true" className="h-6 w-6" />
          {t('media.videoPreviewPage.title')}
        </h1>
        <p className="m-0 text-muted-foreground">{t('media.videoPreviewPage.subtitle')}</p>
        <p className="m-0 text-xs text-muted-foreground">{t('media.videoPreviewPage.shortcuts')}</p>
      </header>
      {state.status === 'loading' && (
        <p role="status" className="m-0 flex items-center gap-2 text-muted-foreground">
          <Spinner size="small" color="inherit" />
          {t('media.videoPreviewPage.loading')}
        </p>
      )}
      {state.status === 'error' && (
        <Alert variant="destructive">
          <AlertTriangle aria-hidden="true" className="h-4 w-4" />
          <AlertDescription className="flex items-center justify-between gap-4">
            {t('media.videoPreviewPage.loadError')}
            <Button variant="outline" size="sm" onClick={reload}>
              <RefreshCw aria-hidden="true" className="mr-2 h-4 w-4" />
              {t('media.videoPreviewPage.retry')}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {state.status === 'ready' && (
        <TimelineStudioPreview
          timeline={timeline}
          assets={state.assets}
          fileName={REFERENCE_REEL_FILE_NAME}
          coverFileName={REFERENCE_REEL_COVER_FILE_NAME}
        />
      )}
    </section>
  );
}
