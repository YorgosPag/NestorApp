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
 *    κυλά. Μόνο ο επεξεργαστής είναι «καμία κύλιση». Το κέλυφος είναι κοινό με το Reel αγγελίας: `ReelStudioOverlay`
 *    (ADR-961 Φ2).
 * 🔒 Δεν γράφει τίποτα· το κουμπί εμφανίζεται μόνο στην εταιρεία του χώρου (η κρίση της κεφαλίδας, Δ11).
 */

import { SlidersHorizontal } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';

import type { VideoEditorTab } from '@/components/video-composer/editor/VideoEditorInspector';
import type { VideoEditorExit } from '@/components/video-composer/editor/VideoEditorTopBar';
import { useWorkspaceIdentity } from '@/contexts/WorkspaceIdentityContext';
import { useCompanyReel, type CompanyReelState } from '@/features/video-studio/company/useCompanyReel';
import { reelAspectFileSuffix } from '@/features/video-studio/reel-kit/reel-aspect';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import type { HumanLanguage } from '@/i18n/languages';
import type { CompanyPhotoSubject } from '@/lib/contacts/company-photos';
import type { TimelineAssets, VideoTimeline } from '@/lib/media/video-composer';
import type { WorkspaceIdentityResponse } from '@/types/company-self-contact';
import type { Contact } from '@/types/contacts';
import { ReelAssetsGate, ReelEditor as ReelEditorShell, ReelFrame, ReelStudioOverlay } from '../ReelStudioOverlay';
import type { CompanyReelDialogProps } from './company-reel-surface-props';
import { CompanyReelGaps, CompanyReelSubjectAdvice, CompanyReelUnusable } from './CompanyReelGaps';
import { CompanyReelOptions } from './CompanyReelOptions';

const K = 'companyReel';
const OPTIONS_TAB_ID = 'reel-options';

export function CompanyReelDialog({ open, onOpenChange, contact }: CompanyReelDialogProps) {
  return (
    <ReelStudioOverlay prefix={K} open={open} onOpenChange={onOpenChange}>
      {(exit) => <CompanyReelSurface exit={exit} contact={contact} />}
    </ReelStudioOverlay>
  );
}

interface SurfaceProps {
  readonly exit: VideoEditorExit;
  readonly contact: Contact;
}

function CompanyReelSurface({ exit, contact }: SurfaceProps) {
  const identity = useWorkspaceIdentity();
  if (identity === null) return <ReelFrame prefix={K} exit={exit}><CompanyReelUnusable reason="not-loaded" /></ReelFrame>;
  return <CompanyReelStudio identity={identity} exit={exit} contact={contact} />;
}

function CompanyReelStudio({ identity, exit, contact }: SurfaceProps & { readonly identity: WorkspaceIdentityResponse }) {
  const reel = useCompanyReel({ identity, contact });
  const { build } = reel;
  const frame = (children: ReactNode) => <ReelFrame prefix={K} exit={exit}>{children}</ReelFrame>;
  if (build.kind === 'no-self-contact') return frame(<CompanyReelUnusable reason="no-self-contact" />);
  if (build.kind === 'self-contact-unusable') return frame(<CompanyReelUnusable reason={build.reason} />);
  if (build.kind === 'incomplete') return frame(<CompanyReelGaps gaps={build.gaps} />);
  return (
    <ReelAssetsGate prefix={K} exit={exit} assets={reel.assets}>
      {(assets) => (reel.timeline === null || reel.language === null ? frame(null) : (
        <ReelEditor
          key={`${reel.language}:${reel.mode}`}
          reel={reel}
          language={reel.language}
          timeline={reel.timeline}
          assets={assets}
          missingSubjects={build.readiness.missingSubjects}
          presentationLanguages={build.readiness.presentationLanguages}
          exit={exit}
        />
      ))}
    </ReelAssetsGate>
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

/** Ο επεξεργαστής της μηχανής· η γλώσσα + ο τρόπος + το σχήμα = η πρώτη καρτέλα (η προεπιλογή του πάνελ). */
function ReelEditor({ reel, language, timeline, assets, missingSubjects, presentationLanguages, exit }: ReelEditorProps) {
  const { t } = useTranslation('video-studio');
  const { mode, setLanguage, setMode, aspect, setAspect, template, setTemplate, templatePreviews, templateLoading } = reel;
  const leadingTabs = useMemo<readonly VideoEditorTab[]>(() => [{
    id: OPTIONS_TAB_ID,
    label: t(`${K}.options.legend`),
    icon: SlidersHorizontal,
    content: (
      <section className="flex flex-col gap-4 p-4">
        <CompanyReelOptions languages={presentationLanguages} language={language} onLanguage={setLanguage}
          mode={mode} onMode={setMode} aspect={aspect} onAspect={setAspect}
          template={template} onTemplate={setTemplate} templatePreviews={templatePreviews} templateLoading={templateLoading} />
        <CompanyReelSubjectAdvice subjects={missingSubjects} />
      </section>
    ),
  }], [t, presentationLanguages, language, setLanguage, mode, setMode, aspect, setAspect,
    template, setTemplate, templatePreviews, templateLoading, missingSubjects]);
  // Ονόματα αρχείων (όχι κείμενο UI): σταθερά, ASCII, ένα ανά γλώσσα και σχήμα — `company-reel-<γλώσσα>[-16x9].mp4`.
  return (
    <ReelEditorShell prefix={K} timeline={timeline} assets={assets}
      fileBase={`company-reel-${language}${reelAspectFileSuffix(aspect)}`}
      exit={exit} leadingTabs={leadingTabs} />
  );
}
