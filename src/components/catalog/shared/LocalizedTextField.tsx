'use client';

/**
 * @fileoverview **Πεδίο πολύγλωσσου κειμένου δεδομένων** — μία είσοδος ανά ανθρώπινη γλώσσα (ADR-923 §5.2).
 * @module components/catalog/shared/LocalizedTextField
 *
 * 🔑 Ο πυρήνας ζει στο `components/shared/forms/LocalizedTextInputs` (κοινός με την επαφή, ADR-956 Δ10).
 * 🔑 Οι γλώσσες **παράγονται** από το `HUMAN_LANGUAGES` — τρίτη γλώσσα στο `languages.ts` ⇒ τρίτη είσοδος εδώ, χωρίς
 *    αλλαγή κώδικα. Η πρώτη (προεπιλεγμένη) είναι η «κύρια»· οι άλλες είναι μεταφράσεις, προαιρετικές (Akeneo).
 */

import { useId } from 'react';

import { Input } from '@/components/ui/input';
import { LocalizedTextInputs, withLanguage } from '@/components/shared/forms/LocalizedTextInputs';
import { HUMAN_LANGUAGES } from '@/i18n/languages';
import type { LocalizedText } from '@/i18n/localized-text';
import type { CatalogIssue } from '@/subapps/catalog/schema/catalog-issues';
import { LANGUAGE_KEYS } from './catalog-labels';
import { useCatalogText } from './catalog-ui-hooks';
import { FieldIssues } from './CatalogIssues';

interface LocalizedTextFieldProps {
  readonly label: string;
  readonly value: LocalizedText;
  readonly onChange: (value: LocalizedText) => void;
  readonly multiline?: boolean;
  readonly disabled?: boolean;
  /** Ευρήματα και η διαδρομή του πεδίου μέσα στον ορισμό (`labels`). */
  readonly issues?: readonly CatalogIssue[];
  readonly path?: string;
}

/** Ο κοινός πυρήνας (`LocalizedTextInputs`, ADR-956 Δ10) με τα ονόματα γλωσσών και τα ευρήματα του καταλόγου. */
export function LocalizedTextField({ label, value, onChange, multiline = false, disabled, issues = [], path }: LocalizedTextFieldProps) {
  const { t } = useCatalogText();
  const issuesId = `${useId()}-issues`;
  return (
    <LocalizedTextInputs
      label={label}
      value={value}
      onChange={onChange}
      multiline={multiline}
      disabled={disabled}
      languageLabel={(language) => t(LANGUAGE_KEYS[language])}
      describedBy={path ? issuesId : undefined}
      footer={path ? <FieldIssues id={issuesId} issues={issues} path={path} /> : null}
    />
  );
}

interface InlineLocalizedInputsProps {
  readonly value: LocalizedText;
  readonly onChange: (value: LocalizedText) => void;
  /** Το προσβάσιμο όνομα του πεδίου· κάθε είσοδος γίνεται «<όνομα> (<γλώσσα>)». */
  readonly label: string;
  readonly disabled?: boolean;
  readonly className?: string;
}

/**
 * **Συμπαγής μορφή**: μία είσοδος ανά γλώσσα, σε μία γραμμή — για γραμμές λιστών και πινάκων (επιλογές, στήλες,
 * ομάδες, κεφαλίδες). Η ίδια παραγωγή γλωσσών από το `HUMAN_LANGUAGES` με το πλήρες πεδίο.
 */
export function InlineLocalizedInputs({ value, onChange, label, disabled, className = 'min-w-28 flex-1' }: InlineLocalizedInputsProps) {
  const { t } = useCatalogText();
  return (
    <>
      {HUMAN_LANGUAGES.map((language) => {
        const name = t('common.labelIn', { label, language: t(LANGUAGE_KEYS[language]) });
        return (
          <Input key={language} className={className} placeholder={t(LANGUAGE_KEYS[language])} aria-label={name}
            value={value[language] ?? ''} disabled={disabled} onChange={(event) => onChange(withLanguage(value, language, event.target.value))} />
        );
      })}
    </>
  );
}
