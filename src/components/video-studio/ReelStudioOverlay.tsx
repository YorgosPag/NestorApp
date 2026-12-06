'use client';

/**
 * @fileoverview **Το κοινό κέλυφος των Reels οντοτήτων** (ADR-961 Ρ3 · Ρ6): επιφάνεια πλήρους παραθύρου, πλαίσιο των
 *   καταστάσεων «όχι έτοιμο», φόρτωση/σφάλμα εικόνων και ο ΙΔΙΟΣ `VideoEditorWorkspace` της μηχανής.
 * @module components/video-studio/ReelStudioOverlay
 *
 * 🔑 **Ένα κέλυφος, πολλές οντότητες**: εταιρεία (`companyReel`) και αγγελία (`listingReel`) διαφέρουν μόνο στον κριτή,
 *    στον προσαρμογέα και στο πρόθεμα των κλειδιών i18n (`video-studio:<prefix>.*`) — το κέλυφος βγήκε από το
 *    `CompanyReelDialog` χωρίς αλλαγή συμπεριφοράς.
 * 🔑 **Τίποτα δεν τρέχει όσο η επιφάνεια είναι κλειστή**: τα παιδιά αποδίδονται ΜΟΝΟ όταν `open`.
 * 🔑 **Edits που ακολουθούν τη φωτογραφία τους σε όλη τη συνεδρία** (ADR-956 Δ59 · ADR-957 Δ3): με `sessionSources` ο
 *    επεξεργαστής παίρνει recipe χωρίς αποθήκευση (`initial: null`) ⇒ κάθε ξαναχτίσιμο του χρονολογίου (σειρά φωτογραφιών ·
 *    σχήμα · γλώσσα · QR) δένει ξανά τα edits κατά βάση. Ό,τι δεν βρίσκει τη βάση του γίνεται stale, ποτέ θεσιακή μετατόπιση.
 * 🔑 Οι καταστάσεις «όχι έτοιμο» = απλό πλαίσιο (κεφαλίδα + κλείσιμο + σώμα που κυλά)· μόνο ο επεξεργαστής είναι
 *    «καμία κύλιση».
 */

import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import type { VideoEditorTab } from '@/components/video-composer/editor/VideoEditorInspector';
import { VideoEditorExitButton, type VideoEditorExit } from '@/components/video-composer/editor/VideoEditorTopBar';
import type { EditorRecipeOptions } from '@/components/video-composer/editor/use-editor-recipe';
import { VideoEditorWorkspace } from '@/components/video-composer/editor/VideoEditorWorkspace';
import { FullscreenOverlay } from '@/core/containers/FullscreenOverlay';
import type { UseTimelineAssets } from '@/hooks/media/useTimelineAssets';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import type { TimelineAssets, TimelineAssetSources, VideoTimeline } from '@/lib/media/video-composer';

/** Το πρόθεμα των κλειδιών του κάθε Reel στο namespace `video-studio`. */
export type ReelPrefix = 'companyReel' | 'listingReel';

interface ReelStudioOverlayProps {
  readonly prefix: ReelPrefix;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** Αποδίδεται ΜΟΝΟ όσο η επιφάνεια είναι ανοιχτή. */
  readonly children: (exit: VideoEditorExit) => ReactNode;
}

/** Επιφάνεια πλήρους παραθύρου πάνω από την καρτέλα της οντότητας· ένα Esc = ένα επίπεδο προς τα έξω. */
export function ReelStudioOverlay({ prefix, open, onOpenChange, children }: ReelStudioOverlayProps) {
  const { t } = useTranslation('video-studio');
  const exit = useMemo<VideoEditorExit>(() => ({ kind: 'close', onClose: () => onOpenChange(false) }), [onOpenChange]);
  return (
    <FullscreenOverlay isFullscreen={open} onToggle={() => onOpenChange(false)} ariaLabel={t(`${prefix}.title`)}>
      {open ? children(exit) : null}
    </FullscreenOverlay>
  );
}

interface ReelFrameProps {
  readonly prefix: ReelPrefix;
  readonly exit: VideoEditorExit;
  readonly children: ReactNode;
}

/** Πλαίσιο των καταστάσεων «όχι έτοιμο»: κεφαλίδα (τίτλος · περιγραφή · κλείσιμο) + σώμα που κυλά. */
export function ReelFrame({ prefix, exit, children }: ReelFrameProps) {
  const { t } = useTranslation('video-studio');
  return (
    <article className="grid h-dvh w-full grid-rows-[auto_minmax(0,1fr)] bg-background text-foreground">
      <header className="flex items-start justify-between gap-4 border-b px-6 py-4">
        <hgroup className="flex flex-col gap-1">
          <h2 className="m-0 text-lg font-semibold">{t(`${prefix}.title`)}</h2>
          <p className="m-0 text-sm text-muted-foreground">{t(`${prefix}.description`)}</p>
        </hgroup>
        <VideoEditorExitButton exit={exit} />
      </header>
      <section className="min-h-0 overflow-y-auto px-6 py-4">{children}</section>
    </article>
  );
}

interface ReelAssetsGateProps {
  readonly prefix: ReelPrefix;
  readonly exit: VideoEditorExit;
  readonly assets: UseTimelineAssets;
  readonly children: (assets: TimelineAssets) => ReactNode;
}

/** Φόρτωση / σφάλμα των εικόνων στο πλαίσιο· έτοιμες ⇒ ο επεξεργαστής. */
export function ReelAssetsGate({ prefix, exit, assets, children }: ReelAssetsGateProps) {
  const { state, reload } = assets;
  if (state.status === 'loading') return <ReelFrame prefix={prefix} exit={exit}><ReelLoading prefix={prefix} /></ReelFrame>;
  if (state.status === 'error') {
    return <ReelFrame prefix={prefix} exit={exit}><ReelLoadError prefix={prefix} onRetry={reload} /></ReelFrame>;
  }
  return <>{children(state.assets)}</>;
}

interface ReelEditorProps {
  readonly prefix: ReelPrefix;
  readonly timeline: VideoTimeline;
  readonly assets: TimelineAssets;
  /** Βάση του ονόματος αρχείου (ASCII, όχι κείμενο UI), π.χ. `company-reel-el`. */
  readonly fileBase: string;
  readonly exit: VideoEditorExit;
  readonly leadingTabs: readonly VideoEditorTab[];
  /**
   * Οι πηγές του χρονολογίου (asset id → url), **σταθερές** όσο ζει η συνεδρία. Δοσμένες ⇒ τα edits ακολουθούν τη
   * φωτογραφία τους όταν ξαναχτίζεται το χρονολόγιο (Δ59)· απούσες ⇒ ο επεξεργαστής όπως πριν.
   */
  readonly sessionSources?: TimelineAssetSources;
}

const keepNothing = (): void => undefined;

/** Recipe συνεδρίας: τίποτα αποθηκευμένο, τίποτα δεν γράφεται — μόνο το δέσιμο των edits κατά βάση (ADR-957 Δ3). */
export function useSessionRecipe(sources: TimelineAssetSources | undefined): EditorRecipeOptions | undefined {
  return useMemo(
    () => (sources !== undefined ? { initial: null, sources, onChange: keepNothing } : undefined),
    [sources],
  );
}

/** Ο ΙΔΙΟΣ επεξεργαστής της μηχανής (ADR-957 §3.20), με αυτόματη αναπαραγωγή. */
export function ReelEditor({ prefix, timeline, assets, fileBase, exit, leadingTabs, sessionSources }: ReelEditorProps) {
  const { t } = useTranslation('video-studio');
  const recipe = useSessionRecipe(sessionSources);
  return (
    <VideoEditorWorkspace timeline={timeline} assets={assets} fileName={`${fileBase}.mp4`}
      coverFileName={`${fileBase}-cover.webp`} title={t(`${prefix}.title`)} exit={exit} leadingTabs={leadingTabs}
      recipe={recipe} autoPlay />
  );
}

function ReelLoading({ prefix }: { readonly prefix: ReelPrefix }) {
  const { t } = useTranslation('video-studio');
  return (
    <p role="status" className="m-0 flex items-center gap-2 text-muted-foreground">
      <Spinner size="small" color="inherit" />
      {t(`${prefix}.loading`)}
    </p>
  );
}

function ReelLoadError({ prefix, onRetry }: { readonly prefix: ReelPrefix; readonly onRetry: () => void }) {
  const { t } = useTranslation('video-studio');
  return (
    <Alert variant="destructive">
      <AlertTriangle aria-hidden="true" className="h-4 w-4" />
      <AlertDescription className="flex items-center justify-between gap-4">
        {t(`${prefix}.loadError`)}
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RefreshCw aria-hidden="true" className="mr-2 h-4 w-4" />
          {t(`${prefix}.retry`)}
        </Button>
      </AlertDescription>
    </Alert>
  );
}
