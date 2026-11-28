'use client';

/**
 * @fileoverview **«Ιστορικό λογοτύπου»** — κάθε λογότυπο που ορίστηκε, με «Επαναφορά» (ADR-951 §4.4).
 * @module components/settings/company/brand/BrandLogoVersions
 *
 * Μοτίβο ιστορικού εκδόσεων (Figma · Google Docs): μικρογραφία στο χαρτί του PDF · πότε · από ποιον · από πού ·
 * σήμα «Τρέχον». Η επαναφορά **δεν** ανεβάζει τίποτα — ξαναδείχνει το ίδιο αμετάβλητο αρχείο. Ενέργεια μόνο με
 * `canEdit` από τον server.
 */

import { useId } from 'react';
import { History } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { fileDisplayUrl } from '@/lib/files/file-display-url';
import { formatDateTime } from '@/lib/intl-formatting';
import type { BrandLogoVersionSource, CompanyBrandLogo, CompanyBrandLogoVersion } from '@/types/company-brand';
import { BrandLogoPaper } from './BrandLogoPaper';
import { useBrandLogoVersions, type BrandLogoVersionsProblem } from './useBrandLogoVersions';

const SOURCE_KEY: Readonly<Record<BrandLogoVersionSource, string>> = {
  upload: 'orgStructure.brandLogo.versions.source.upload',
  'contact-image': 'orgStructure.brandLogo.versions.source.contactImage',
  adopted: 'orgStructure.brandLogo.versions.source.adopted',
};

const PROBLEM_KEY: Readonly<Record<BrandLogoVersionsProblem, string>> = {
  'load-failed': 'orgStructure.brandLogo.versions.loadFailed',
  'restore-failed': 'orgStructure.brandLogo.versions.restoreFailed',
  'unavailable-bytes': 'orgStructure.brandLogo.versions.unavailableBytes',
};

interface VersionRowProps {
  readonly version: CompanyBrandLogoVersion;
  readonly isCurrent: boolean;
  readonly canEdit: boolean;
  readonly restoring: string | null;
  readonly onRestore: (fileId: string) => void;
}

function VersionRow({ version, isCurrent, canEdit, restoring, onRestore }: VersionRowProps) {
  const { t } = useTranslation('org-structure');
  const { brandLogo } = version;
  const date = formatDateTime(version.createdAt);
  const src = fileDisplayUrl({ storagePath: brandLogo.storagePath, contentType: brandLogo.contentType });
  return (
    <li className="flex items-center gap-3">
      <BrandLogoPaper src={src} alt={t('orgStructure.brandLogo.versions.alt', { date })} size="thumb" />
      <p className="min-w-0 flex-1 space-y-0.5 text-sm">
        <span className="block">{date}</span>
        <span className="block text-xs text-muted-foreground">
          {t(SOURCE_KEY[version.source])}
          {version.createdByName ? ` · ${t('orgStructure.brandLogo.versions.by', { name: version.createdByName })}` : null}
        </span>
      </p>
      {isCurrent ? <Badge variant="secondary">{t('orgStructure.brandLogo.versions.current')}</Badge> : null}
      {!isCurrent && canEdit ? (
        <Button type="button" size="sm" variant="outline" disabled={restoring !== null} onClick={() => onRestore(brandLogo.fileId)}>
          {restoring === brandLogo.fileId ? t('orgStructure.brandLogo.versions.restoring') : t('orgStructure.brandLogo.versions.restore')}
        </Button>
      ) : null}
    </li>
  );
}

interface BrandLogoVersionsProps {
  /** Αλλάζει όταν ο server επιβεβαιώσει ανέβασμα/αφαίρεση ⇒ ξαναδιάβασμα. */
  readonly revision: number;
  readonly onRestored: (brandLogo: CompanyBrandLogo | null) => void;
}

export function BrandLogoVersions({ revision, onRestored }: BrandLogoVersionsProps) {
  const { t } = useTranslation('org-structure');
  const { state, restore } = useBrandLogoVersions(revision, onRestored);
  const titleId = useId();
  const view = state.view;
  return (
    <section aria-labelledby={titleId} className="space-y-3">
      <header className="space-y-1">
        <h3 id={titleId} className="flex items-center gap-2 text-sm font-semibold">
          <History className="h-4 w-4" aria-hidden />{t('orgStructure.brandLogo.versions.title')}
        </h3>
        <p className="text-xs text-muted-foreground">{t('orgStructure.brandLogo.versions.description')}</p>
      </header>
      {view !== null && view.versions.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('orgStructure.brandLogo.versions.empty')}</p>
      ) : null}
      {view !== null && view.versions.length > 0 ? (
        <ol className="space-y-2">
          {view.versions.map((version) => (
            <VersionRow
              key={version.brandLogo.fileId} version={version} isCurrent={version.brandLogo.fileId === view.currentFileId}
              canEdit={view.canEdit} restoring={state.restoring} onRestore={(id) => void restore(id)}
            />
          ))}
        </ol>
      ) : null}
      {state.problem !== null ? <p role="alert" className="text-sm text-destructive">{t(PROBLEM_KEY[state.problem])}</p> : null}
    </section>
  );
}
