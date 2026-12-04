'use client';

/**
 * @fileoverview **Το στούντιο «Reel εταιρείας»** πάνω από την καρτέλα της εταιρείας του χώρου (ADR-956 Δ58(1) · Δ11 ·
 *   Δ17 · Δ19): πρώτα ο κριτής («τι λείπει;»), μετά γλώσσα + τρόπος εμφάνισης, μετά ο ΙΔΙΟΣ player / εξαγωγή /
 *   ζώνες / εξώφυλλο της μηχανής (`TimelineStudioPreview`, ADR-957 §3.14–3.17).
 * @module components/video-studio/company/CompanyReelDialog
 *
 * 🔑 **Κανένας δεύτερος player, εξαγωγή ή κριτής**: όλα έρχονται από τη μηχανή και τον προσαρμογέα.
 * 🔑 **Τίποτα δεν τρέχει όσο το παράθυρο είναι κλειστό**: το σώμα ζει μέσα στο `DialogContent`, που ο Radix
 *    αποπροσαρτά στο κλείσιμο — καμία μέτρηση, καμία φόρτωση εικόνων, και τα bitmaps απελευθερώνονται.
 * 🔑 Η προεπισκόπηση έχει **κλειδί γλώσσα + τρόπο**: νέο χρονολόγιο ⇒ νέα εξαγωγή/εξώφυλλο, ποτέ παλιά κατάσταση.
 * 🔒 Δεν γράφει τίποτα· το κουμπί εμφανίζεται μόνο στην εταιρεία του χώρου (η κρίση της κεφαλίδας, Δ11).
 */

import { AlertTriangle, RefreshCw } from 'lucide-react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/spinner';
import { TimelineStudioPreview } from '@/components/video-composer/TimelineStudioPreview';
import { useWorkspaceIdentity } from '@/contexts/WorkspaceIdentityContext';
import { useCompanyReel, type CompanyReelState } from '@/features/video-studio/company/useCompanyReel';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import type { WorkspaceIdentityResponse } from '@/types/company-self-contact';
import type { Contact } from '@/types/contacts';
import type { CompanyReelDialogProps } from './company-reel-surface-props';
import { CompanyReelGaps, CompanyReelSubjectAdvice, CompanyReelUnusable } from './CompanyReelGaps';
import { CompanyReelOptions } from './CompanyReelOptions';

const K = 'companyReel';

/** Ονόματα αρχείων (όχι κείμενο UI): σταθερά, ASCII, ένα ανά γλώσσα. */
const reelFileName = (language: string): string => `company-reel-${language}.mp4`;
const reelCoverFileName = (language: string): string => `company-reel-${language}-cover.webp`;

export function CompanyReelDialog({ open, onOpenChange, contact }: CompanyReelDialogProps) {
  const { t } = useTranslation('video-studio');
  const identity = useWorkspaceIdentity();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl" className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t(`${K}.title`)}</DialogTitle>
          <DialogDescription>{t(`${K}.description`)}</DialogDescription>
        </DialogHeader>
        {identity === null
          ? <CompanyReelUnusable reason="not-loaded" />
          : <CompanyReelStudio identity={identity} contact={contact} />}
      </DialogContent>
    </Dialog>
  );
}

function CompanyReelStudio({ identity, contact }: { readonly identity: WorkspaceIdentityResponse; readonly contact: Contact }) {
  const reel = useCompanyReel({ identity, contact });
  const { build } = reel;
  if (build.kind === 'no-self-contact') return <CompanyReelUnusable reason="no-self-contact" />;
  if (build.kind === 'self-contact-unusable') return <CompanyReelUnusable reason={build.reason} />;
  if (build.kind === 'incomplete') return <CompanyReelGaps gaps={build.gaps} />;
  return (
    <section className="flex flex-col gap-4">
      <CompanyReelOptions
        languages={build.readiness.presentationLanguages}
        language={reel.language}
        onLanguage={reel.setLanguage}
        mode={reel.mode}
        onMode={reel.setMode}
      />
      <CompanyReelSubjectAdvice subjects={build.readiness.missingSubjects} />
      <CompanyReelPreview reel={reel} />
    </section>
  );
}

function CompanyReelPreview({ reel }: { readonly reel: CompanyReelState }) {
  const { t } = useTranslation('video-studio');
  const { state, reload } = reel.assets;
  if (state.status === 'loading') {
    return (
      <p role="status" className="m-0 flex items-center gap-2 text-muted-foreground">
        <Spinner size="small" color="inherit" />
        {t(`${K}.loading`)}
      </p>
    );
  }
  if (state.status === 'error') {
    return (
      <Alert variant="destructive">
        <AlertTriangle aria-hidden="true" className="h-4 w-4" />
        <AlertDescription className="flex items-center justify-between gap-4">
          {t(`${K}.loadError`)}
          <Button variant="outline" size="sm" onClick={reload}>
            <RefreshCw aria-hidden="true" className="mr-2 h-4 w-4" />
            {t(`${K}.retry`)}
          </Button>
        </AlertDescription>
      </Alert>
    );
  }
  if (reel.timeline === null || reel.language === null) return null;
  return (
    <TimelineStudioPreview
      key={`${reel.language}:${reel.mode}`}
      timeline={reel.timeline}
      assets={state.assets}
      fileName={reelFileName(reel.language)}
      coverFileName={reelCoverFileName(reel.language)}
      autoPlay
    />
  );
}
