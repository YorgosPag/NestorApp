'use client';

/**
 * @fileoverview **Οι επιλογές του Reel εταιρείας**: γλώσσα (μόνο όσες έχουν παρουσίαση, Δ19) και τρόπος εμφάνισης της
 *   παρουσίασης (`COMPANY_PRESENTATION_MODES`, απόφαση Giorgio 2026-12-03) (ADR-956 Δ58).
 * @module components/video-studio/company/CompanyReelOptions
 *
 * 🔑 Το ΕΝΑ «μία επιλογή από λίγες» της εφαρμογής (`ChoiceField`: Radio σε `<fieldset>`, όχι Select, για 2–4 επιλογές).
 * 🔑 Η εξήγηση του επιλεγμένου τρόπου φαίνεται κάτω από την ομάδα — ένα κείμενο, όχι τρία.
 */

import { ChoiceField } from '@/components/document-registry/IssuanceChoiceField';
import {
  COMPANY_PRESENTATION_MODES,
  type CompanyPresentationMode,
} from '@/features/video-studio/company/company-video-timeline';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import type { HumanLanguage } from '@/i18n/languages';

const K = 'companyReel.options';

export interface CompanyReelOptionsProps {
  readonly languages: readonly HumanLanguage[];
  readonly language: HumanLanguage | null;
  readonly onLanguage: (language: HumanLanguage) => void;
  readonly mode: CompanyPresentationMode;
  readonly onMode: (mode: CompanyPresentationMode) => void;
}

export function CompanyReelOptions({ languages, language, onLanguage, mode, onMode }: CompanyReelOptionsProps) {
  const { t } = useTranslation('video-studio');
  return (
    <section aria-label={t(`${K}.legend`)} className="flex flex-wrap gap-x-8 gap-y-4">
      {languages.length > 1 && (
        <ChoiceField
          legend={t(`${K}.language`)}
          options={languages}
          value={language}
          onChange={onLanguage}
          labelOf={(value) => t(`${K}.languages.${value}`)}
        />
      )}
      <section className="flex min-w-0 max-w-md flex-col gap-1">
        <ChoiceField
          legend={t(`${K}.mode`)}
          options={COMPANY_PRESENTATION_MODES}
          value={mode}
          onChange={onMode}
          labelOf={(value) => t(`${K}.modes.${value}.label`)}
        />
        <p className="m-0 text-xs text-muted-foreground">{t(`${K}.modes.${mode}.hint`)}</p>
      </section>
    </section>
  );
}
