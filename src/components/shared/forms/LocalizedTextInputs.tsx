'use client';

/**
 * @fileoverview **Πεδίο πολύγλωσσου κειμένου δεδομένων — ο κοινός πυρήνας** (ADR-923 §5.2 · ADR-956 Δ10).
 * @module components/shared/forms/LocalizedTextInputs
 *
 * 🔑 **Μία είσοδος ανά ανθρώπινη γλώσσα**, παραγόμενη από το `HUMAN_LANGUAGES` — τρίτη γλώσσα στο `languages.ts` ⇒
 *    τρίτη είσοδος εδώ, χωρίς αλλαγή κώδικα. Η αποθήκευση είναι το SSoT `LocalizedText` (`@/i18n/localized-text`).
 * 🔑 **Χωρίς λεξιλόγιο τομέα**: ο καταναλωτής δίνει το όνομα κάθε γλώσσας (ο κατάλογος από τα δικά του κλειδιά, η επαφή
 *    από το CLDR) και ό,τι μπαίνει κάτω από το πεδίο (ευρήματα καταλόγου). Γεννήθηκε όταν η **δεύτερη** οθόνη (επαφή) το
 *    χρειάστηκε — ο πυρήνας του καταλόγου μετακόμισε εδώ αντί να αντιγραφεί (N.0.2).
 * 🔑 Προαιρετικό **όριο χαρακτήρων ανά γλώσσα** με μετρητή (`aria-live`), όπως το «About» του LinkedIn.
 */

import React, { useId } from 'react';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { HUMAN_LANGUAGES, type HumanLanguage } from '@/i18n/languages';
import type { LocalizedText } from '@/i18n/localized-text';

export interface LocalizedTextInputsProps {
  readonly label: string;
  readonly value: LocalizedText;
  readonly onChange: (value: LocalizedText) => void;
  /** Το εμφανιζόμενο όνομα μιας γλώσσας (π.χ. «EL» ή «Ελληνικά»). */
  readonly languageLabel: (language: HumanLanguage) => string;
  readonly multiline?: boolean;
  readonly rows?: number;
  readonly disabled?: boolean;
  /** Ανώτατο μήκος ανά γλώσσα — με μετρητή κάτω από κάθε είσοδο. */
  readonly maxLength?: number;
  /** Κείμενο μετρητή, π.χ. `(n, max) => t('…', { count: n, max })`. Υποχρεωτικό όταν δίνεται `maxLength`. */
  readonly counterLabel?: (length: number, max: number) => string;
  /** Το id του στοιχείου που περιγράφει το πεδίο (ευρήματα, υπόδειξη). */
  readonly describedBy?: string;
  /** Ό,τι εμφανίζεται κάτω από τις εισόδους (π.χ. ευρήματα καταλόγου). */
  readonly footer?: React.ReactNode;
}

/** Νέα τιμή με αλλαγμένη τη μία γλώσσα — κενό ⇒ το κλειδί φεύγει (η απουσία είναι νόμιμη κατάσταση). */
export function withLanguage(value: LocalizedText, language: HumanLanguage, text: string): LocalizedText {
  const next: LocalizedText = { ...value };
  if (text.length === 0) delete next[language];
  else next[language] = text;
  return next;
}

interface LanguageControlProps extends Pick<LocalizedTextInputsProps, 'multiline' | 'rows' | 'disabled' | 'maxLength' | 'counterLabel'> {
  readonly id: string;
  readonly text: string;
  readonly describedBy?: string;
  readonly onText: (text: string) => void;
}

function LanguageControl({ id, text, multiline, rows, disabled, maxLength, counterLabel, describedBy, onText }: LanguageControlProps) {
  const counterId = `${id}-counter`;
  const counted = maxLength !== undefined && counterLabel !== undefined;
  const ariaDescribedBy = [describedBy, counted ? counterId : undefined].filter(Boolean).join(' ') || undefined;
  const shared = { id, value: text, disabled, maxLength, 'aria-describedby': ariaDescribedBy };
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-1">
      {multiline
        ? <Textarea {...shared} rows={rows} onChange={(event) => onText(event.target.value)} />
        : <Input {...shared} onChange={(event) => onText(event.target.value)} />}
      {counted ? (
        <span id={counterId} aria-live="polite" className="self-end text-xs text-muted-foreground">
          {counterLabel(text.length, maxLength)}
        </span>
      ) : null}
    </span>
  );
}

export function LocalizedTextInputs({
  label, value, onChange, languageLabel, multiline = false, rows, disabled, maxLength, counterLabel, describedBy, footer,
}: LocalizedTextInputsProps) {
  const baseId = useId();
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0">
      <legend className="mb-1 text-sm font-medium text-foreground">{label}</legend>
      {HUMAN_LANGUAGES.map((language) => {
        const id = `${baseId}-${language}`;
        return (
          <div key={language} className="flex items-start gap-2">
            <Label htmlFor={id} className="mt-2 w-8 shrink-0 text-xs uppercase text-muted-foreground">
              {languageLabel(language)}
            </Label>
            <LanguageControl
              id={id} text={value[language] ?? ''} multiline={multiline} rows={rows} disabled={disabled}
              maxLength={maxLength} counterLabel={counterLabel} describedBy={describedBy}
              onText={(text) => onChange(withLanguage(value, language, text))}
            />
          </div>
        );
      })}
      {footer}
    </fieldset>
  );
}
