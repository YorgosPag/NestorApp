'use client';

/**
 * @fileoverview **«Παρουσίαση εταιρείας»** — το δημόσιο βιογραφικό της επαφής-εταιρείας, ανά γλώσσα (ADR-956 Δ10).
 * @module components/contacts/details/company/ContactCompanyPresentation
 *
 * 🔑 Ο κοινός πυρήνας πολύγλωσσου κειμένου (`LocalizedTextInputs`) — ίδιος με του καταλόγου, όχι τρίτο αντίγραφο.
 * 🔑 Όριο ανά γλώσσα + μετρητής (LinkedIn «About») · ρητή υπόδειξη ότι οι πρώτοι χαρακτήρες είναι αυτό που φαίνεται
 *    πριν το «περισσότερα» και ο «γάντζος» του βίντεο (ADR-956 Δ14).
 * 🔑 Η τιμή ζει στο `formData.companyPresentation`· την αποθηκεύει το σχήμα της εταιρείας (`company-field-schema`).
 */

import { useId } from 'react';

import { LocalizedTextInputs } from '@/components/shared/forms/LocalizedTextInputs';
import {
  COMPANY_PRESENTATION_HOOK_LENGTH,
  COMPANY_PRESENTATION_MAX_LENGTH,
} from '@/config/company-gemi/sections/presentation';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import type { LocalizedText } from '@/i18n/localized-text';
import type { ContactFormData } from '@/types/ContactFormTypes';

interface ContactCompanyPresentationProps {
  readonly formData: ContactFormData;
  readonly setFormData?: (data: ContactFormData) => void;
  readonly disabled: boolean;
}

export function ContactCompanyPresentation({ formData, setFormData, disabled }: ContactCompanyPresentationProps) {
  const { t } = useTranslation('forms');
  const hintId = useId();
  const onChange = (companyPresentation: LocalizedText) => setFormData?.({ ...formData, companyPresentation });
  return (
    <section className="mt-4 flex flex-col gap-2">
      <LocalizedTextInputs
        label={t('company.companyPresentation')}
        value={formData.companyPresentation ?? {}}
        onChange={onChange}
        languageLabel={(language) => t(`languageShort.${language}`)}
        multiline
        rows={8}
        disabled={disabled || !setFormData}
        maxLength={COMPANY_PRESENTATION_MAX_LENGTH}
        counterLabel={(length, max) => t('company.companyPresentationCounter', { length, max })}
        describedBy={hintId}
      />
      <p id={hintId} className="text-xs text-muted-foreground">
        {t('helpTexts.companyPresentation', { hook: COMPANY_PRESENTATION_HOOK_LENGTH })}
      </p>
    </section>
  );
}
