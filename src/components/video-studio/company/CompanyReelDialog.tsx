'use client';

/**
 * @fileoverview **Το στούντιο «Reel εταιρείας»** πάνω από την καρτέλα της εταιρείας του χώρου (ADR-956 Δ58(1) · Δ11 ·
 *   Δ17 · Δ19): πρώτα ο κριτής («τι λείπει;»), μετά ο ΙΔΙΟΣ επεξεργαστής της μηχανής (`VideoEditorWorkspace`,
 *   ADR-957 §3.20) με τη γλώσσα + τον τρόπο εμφάνισης ως πρώτη καρτέλα του πάνελ ιδιοτήτων.
 * @module components/video-studio/company/CompanyReelDialog
 *
 * 🔑 **Επιφάνεια πλήρους παραθύρου, όχι διάλογος** (ADR-957 §3.20 (δ) μέρος 2): `FullscreenOverlay` πάνω από την
 *    εφαρμογή — ο άνθρωπος μένει στην καρτέλα της εταιρείας, ένα Esc = ένα επίπεδο προς τα έξω (πρώτα το κάτω φύλλο
 *    σε κινητό, μετά η επιφάνεια).
 * 🔑 **Κανένας δεύτερος player, εξαγωγή ή κριτής**: όλα έρχονται από τη μηχανή και τον προσαρμογέα.
 * 🔑 **Τίποτα δεν τρέχει όσο η επιφάνεια είναι κλειστή**: τα παιδιά αποδίδονται ΜΟΝΟ όταν `open` — καμία μέτρηση,
 *    καμία φόρτωση εικόνων, και τα bitmaps απελευθερώνονται στο κλείσιμο.
 * 🔑 Ο επεξεργαστής έχει **κλειδί γλώσσα + τρόπο**: νέο χρονολόγιο ⇒ νέα εξαγωγή/εξώφυλλο, ποτέ παλιά κατάσταση.
 *    ⚠️ Συνέπεια: σε κινητό η αλλαγή γλώσσας/τρόπου κλείνει το κάτω φύλλο και η καρτέλα γυρίζει στις επιλογές —
 *    εκεί όπου ήταν ήδη ο άνθρωπος.
 * 🔑 Οι καταστάσεις «όχι έτοιμο» (άχρηστη · κενά · φόρτωση · σφάλμα) = απλό πλαίσιο: κεφαλίδα + κλείσιμο + σώμα που
 *    κυλά. Μόνο ο επεξεργαστής είναι «καμία κύλιση».
 * 🔒 Δεν γράφει τίποτα· το κουμπί εμφανίζεται μόνο στην εταιρεία του χώρου (η κρίση της κεφαλίδας, Δ11).
 */

import { AlertTriangle, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import type { VideoEditorTab } from '@/components/video-composer/editor/VideoEditorInspector';
import { VideoEditorExitButton, type VideoEditorExit } from '@/components/video-composer/editor/VideoEditorTopBar';
import { VideoEditorWorkspace } from '@/components/video-composer/editor/VideoEditorWorkspace';
import { useWorkspaceIdentity } from '@/contexts/WorkspaceIdentityContext';
import { FullscreenOverlay } from '@/core/containers/FullscreenOverlay';
import { useCompanyReel, type CompanyReelState } from '@/features/video-studio/company/useCompanyReel';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import type { HumanLanguage } from '@/i18n/languages';
import type { CompanyPhotoSubject } from '@/lib/contacts/company-photos';
import type { TimelineAssets, VideoTimeline } from '@/lib/media/video-composer';
import type { WorkspaceIdentityResponse } from '@/types/company-self-contact';
import type { Contact } from '@/types/contacts';
import type { CompanyReelDialogProps } from './company-reel-surface-props';
import { CompanyReelGaps, CompanyReelSubjectAdvice, CompanyReelUnusable } from './CompanyReelGaps';
import { CompanyReelOptions } from './CompanyReelOptions';

const K = 'companyReel';
const OPTIONS_TAB_ID = 'reel-options';

/** Ονόματα αρχείων (όχι κείμενο UI): σταθερά, ASCII, ένα ανά γλώσσα. */
const reelFileName = (language: string): string => `company-reel-${language}.mp4`;
const reelCoverFileName = (language: string): string => `company-reel-${language}-cover.webp`;

export function CompanyReelDialog({ open, onOpenChange, contact }: CompanyReelDialogProps) {
  const { t } = useTranslation('video-studio');
  const exit = useMemo<VideoEditorExit>(() => ({ kind: 'close', onClose: () => onOpenChange(false) }), [onOpenChange]);
  return (
    <FullscreenOverlay isFullscreen={open} onToggle={() => onOpenChange(false)} ariaLabel={t(`${K}.title`)}>
      {open ? <CompanyReelSurface exit={exit} contact={contact} /> : null}
    </FullscreenOverlay>
  );
}

interface SurfaceProps {
  readonly exit: VideoEditorExit;
  readonly contact: Contact;
}

function CompanyReelSurface({ exit, contact }: SurfaceProps) {
  const identity = useWorkspaceIdentity();
  if (identity === null) return <ReelFrame exit={exit}><CompanyReelUnusable reason="not-loaded" /></ReelFrame>;
  return <CompanyReelStudio identity={identity} exit={exit} contact={contact} />;
}

function CompanyReelStudio({ identity, exit, contact }: SurfaceProps & { readonly identity: WorkspaceIdentityResponse }) {
  const reel = useCompanyReel({ identity, contact });
  const { build } = reel;
  if (build.kind === 'no-self-contact') return <ReelFrame exit={exit}><CompanyReelUnusable reason="no-self-contact" /></ReelFrame>;
  if (build.kind === 'self-contact-unusable') return <ReelFrame exit={exit}><CompanyReelUnusable reason={build.reason} /></ReelFrame>;
  if (build.kind === 'incomplete') return <ReelFrame exit={exit}><CompanyReelGaps gaps={build.gaps} /></ReelFrame>;
  const { state, reload } = reel.assets;
  if (state.status === 'loading') return <ReelFrame exit={exit}><ReelLoading /></ReelFrame>;
  if (state.status === 'error') return <ReelFrame exit={exit}><ReelLoadError onRetry={reload} /></ReelFrame>;
  if (reel.timeline === null || reel.language === null) return <ReelFrame exit={exit}>{null}</ReelFrame>;
  return (
    <ReelEditor
      key={`${reel.language}:${reel.mode}`}
      reel={reel}
      language={reel.language}
      timeline={reel.timeline}
      assets={state.assets}
      missingSubjects={build.readiness.missingSubjects}
      presentationLanguages={build.readiness.presentationLanguages}
      exit={exit}
    />
  );
}

interface ReelEditorProps {
  readonly reel: CompanyReelState;
  readonly language: HumanLanguage;
  readonly timeline: VideoTimeline;
  readonly assets: TimelineAssets;
  readonly missingSubjects: readonly CompanyPhotoSubject[];
  readonly presentationLanguages: readonly HumanLanguage[];
  readonly exit: VideoEditorExit;
}

/** Ο επεξεργαστής της μηχανής· η γλώσσα + ο τρόπος = η πρώτη καρτέλα (η προεπιλογή του πάνελ). */
function ReelEditor({ reel, language, timeline, assets, missingSubjects, presentationLanguages, exit }: ReelEditorProps) {
  const { t } = useTranslation('video-studio');
  const { mode, setLanguage, setMode } = reel;
  const leadingTabs = useMemo<readonly VideoEditorTab[]>(() => [{
    id: OPTIONS_TAB_ID,
    label: t(`${K}.options.legend`),
    icon: SlidersHorizontal,
    content: (
      <section className="flex flex-col gap-4 p-4">
        <CompanyReelOptions languages={presentationLanguages} language={language} onLanguage={setLanguage}
          mode={mode} onMode={setMode} />
        <CompanyReelSubjectAdvice subjects={missingSubjects} />
      </section>
    ),
  }], [t, presentationLanguages, language, setLanguage, mode, setMode, missingSubjects]);
  return (
    <VideoEditorWorkspace timeline={timeline} assets={assets} fileName={reelFileName(language)}
      coverFileName={reelCoverFileName(language)} title={t(`${K}.title`)} exit={exit} leadingTabs={leadingTabs} autoPlay />
  );
}

/** Πλαίσιο των καταστάσεων «όχι έτοιμο»: κεφαλίδα (τίτλος · περιγραφή · κλείσιμο) + σώμα που κυλά. */
function ReelFrame({ exit, children }: { readonly exit: VideoEditorExit; readonly children: ReactNode }) {
  const { t } = useTranslation('video-studio');
  return (
    <article className="grid h-dvh w-full grid-rows-[auto_minmax(0,1fr)] bg-background text-foreground">
      <header className="flex items-start justify-between gap-4 border-b px-6 py-4">
        <hgroup className="flex flex-col gap-1">
          <h2 className="m-0 text-lg font-semibold">{t(`${K}.title`)}</h2>
          <p className="m-0 text-sm text-muted-foreground">{t(`${K}.description`)}</p>
        </hgroup>
        <VideoEditorExitButton exit={exit} />
      </header>
      <section className="min-h-0 overflow-y-auto px-6 py-4">{children}</section>
    </article>
  );
}

function ReelLoading() {
  const { t } = useTranslation('video-studio');
  return (
    <p role="status" className="m-0 flex items-center gap-2 text-muted-foreground">
      <Spinner size="small" color="inherit" />
      {t(`${K}.loading`)}
    </p>
  );
}

function ReelLoadError({ onRetry }: { readonly onRetry: () => void }) {
  const { t } = useTranslation('video-studio');
  return (
    <Alert variant="destructive">
      <AlertTriangle aria-hidden="true" className="h-4 w-4" />
      <AlertDescription className="flex items-center justify-between gap-4">
        {t(`${K}.loadError`)}
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RefreshCw aria-hidden="true" className="mr-2 h-4 w-4" />
          {t(`${K}.retry`)}
        </Button>
      </AlertDescription>
    </Alert>
  );
}
