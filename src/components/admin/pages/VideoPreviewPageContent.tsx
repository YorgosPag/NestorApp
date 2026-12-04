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
 * ADR-957 §3.20: ο ΧΩΡΟΣ ΕΡΓΑΣΙΑΣ ΤΟΥ ΕΠΕΞΕΡΓΑΣΤΗ (`VideoEditorWorkspace`) — πλήρες παράθυρο, χωρίς κύλιση, ο ΙΔΙΟΣ
 * player/εξαγωγή/ζώνες/εξώφυλλο/λωρίδα με το Reel εταιρείας (ADR-956), όχι δεύτερη συναρμολόγηση. Χωρίς αυτόματη
 * αναπαραγωγή: εργαλείο επεξεργασίας. Τα καθολικά (γλώσσα · θέμα · λογαριασμός) = `ShellUtilities` (CHECK 3.72).
 *
 * 🔒 Η πρόσβαση φυλάσσεται από το `(studio)/layout.tsx` (`AdminPageGate`, `ADMIN_SECTION_ACCESS`)· η σελίδα δεν
 * γράφει τίποτα.
 * @module components/admin/pages/VideoPreviewPageContent
 * @performance η ομάδα `(studio)` είναι δικό της τμήμα κώδικα (Next.js ανά διαδρομή)· όχι πια μέσω AdminRoutes (ADR-957 §3.20)
 */

import { AlertTriangle, RefreshCw } from 'lucide-react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import type { VideoEditorExit } from '@/components/video-composer/editor/VideoEditorTopBar';
import { VideoEditorWorkspace } from '@/components/video-composer/editor/VideoEditorWorkspace';
import { ShellUtilities } from '@/core/containers/ShellUtilities';
import { useReferenceReelTimeline } from '@/hooks/media/useReferenceReelTimeline';
import { useTimelineAssets } from '@/hooks/media/useTimelineAssets';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { REFERENCE_REEL_SOURCES } from '@/lib/media/video-composer';

const NS = 'files-media';
/** Όνομα αρχείου (όχι κείμενο UI): σταθερό, ASCII, ίδιο σε κάθε γλώσσα. */
const REFERENCE_REEL_FILE_NAME = 'reference-reel.mp4';
/** Το εξώφυλλο (ADR-957 §3.16): ίδια μορφή με το εξώφυλλο ανεβασμένου βίντεο (`VIDEO_POSTER_MIME` = WebP). */
const REFERENCE_REEL_COVER_FILE_NAME = 'reference-reel-cover.webp';
/**
 * Το «← Πίσω» του επεξεργαστή: η κονσόλα διαχείρισης, απ' όπου ανοίγει (AdminSidebar). ⚠️ ΟΧΙ σκέτο `/admin` — δεν υπάρχει
 * σελίδα-ρίζα (404, μετρημένο ζωντανά 2026-12-04)· η πρώτη καταχώριση της `AdminSidebar` είναι η είσοδος της κονσόλας.
 */
const EXIT = { kind: 'link', href: '/admin/role-management' } as const satisfies VideoEditorExit;

export function VideoPreviewPageContent() {
  const { t } = useTranslation(NS);
  const { state, reload } = useTimelineAssets(REFERENCE_REEL_SOURCES);
  const timeline = useReferenceReelTimeline();

  if (state.status !== 'ready') {
    return (
      <main className="flex h-dvh items-center justify-center p-6">
        {state.status === 'loading' ? (
          <p role="status" className="m-0 flex items-center gap-2 text-muted-foreground">
            <Spinner size="small" color="inherit" />
            {t('media.videoPreviewPage.loading')}
          </p>
        ) : (
          <Alert variant="destructive" className="max-w-lg">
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
      </main>
    );
  }
  return (
    <VideoEditorWorkspace
      timeline={timeline}
      assets={state.assets}
      fileName={REFERENCE_REEL_FILE_NAME}
      coverFileName={REFERENCE_REEL_COVER_FILE_NAME}
      title={t('media.videoPreviewPage.title')}
      exit={EXIT}
      utilities={<ShellUtilities />}
    />
  );
}
