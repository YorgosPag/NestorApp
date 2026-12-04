'use client';

/**
 * @fileoverview **Μία γραμμή της πρότασης** (ADR-960 Φ3) — «τώρα → πρόταση», το απόσπασμα που την τεκμηριώνει, η πηγή,
 * και η επιλογή του ανθρώπου.
 * @module components/owner-property/intake/ListingIntakeRow
 *
 * 🔑 **Το «γιατί» είναι το ίδιο το απόσπασμα** — όχι γενική εξήγηση: η Φ2 έχει ήδη επαληθεύσει ότι υπάρχει κατά λέξη στο
 * κείμενο του ανθρώπου. Ο άνθρωπος βλέπει **τα δικά του λόγια** δίπλα στην τιμή.
 * 🔑 **Η κατάσταση λέγεται με λέξη, όχι μόνο με χρώμα** (WCAG 1.4.1) — ίδια αρχή με τον πίνακα του ΠΕΑ.
 * 🔑 **Διαφωνία πηγών = ορατή** (Α7): όλες οι τιμές που ειπώθηκαν, όχι μόνο η νικήτρια.
 */

import React from 'react';

import { Checkbox } from '@/components/ui/checkbox';
import { useTranslation, type Translate } from '@/i18n/hooks/useTranslation';
import type {
  IntakeFieldProposal,
  IntakeFieldStatus,
  IntakeSourceKind,
  JudgedIntakeCandidate,
} from '@/lib/owner-property/listing-intake-proposal';

import { intakeFieldLabel, intakeValueText } from './intake-value-text';

const K = 'property-market:offer.intake';

const STATUS_KEY: Readonly<Record<IntakeFieldStatus, string>> = {
  fill: `${K}.status.fill`,
  matches: `${K}.status.matches`,
  'conflicts-with-you': `${K}.status.conflictsWithYou`,
};

const SOURCE_KEY: Readonly<Record<IntakeSourceKind, string>> = {
  text: `${K}.source.text`,
  voice: `${K}.source.voice`,
  document: `${K}.source.document`,
  photo: `${K}.source.photo`,
};

/** Οι διαφορετικές τιμές που ειπώθηκαν, με τη σειρά της κατάταξης· καμία διπλή. */
function distinctValuesText(proposal: IntakeFieldProposal, t: Translate): string {
  const texts = proposal.candidates.map((judged: JudgedIntakeCandidate) => intakeValueText(proposal.field, judged.value, t));
  return [...new Set(texts)].join(' · ');
}

function RowEvidence({ proposal, t }: { readonly proposal: IntakeFieldProposal; readonly t: Translate }) {
  const { evidence, source } = proposal.suggested.candidate;
  return (
    <p className="m-0 text-xs text-muted-foreground">
      {evidence !== null && evidence.trim() !== '' && (
        <>
          <q className="text-foreground">{evidence}</q>
          {' · '}
        </>
      )}
      {t(SOURCE_KEY[source.kind])}
    </p>
  );
}

function RowValues({ proposal, t }: { readonly proposal: IntakeFieldProposal; readonly t: Translate }) {
  const current = intakeValueText(proposal.field, proposal.current, t);
  return (
    <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
      <dt className="text-muted-foreground">{t(`${K}.current`)}</dt>
      <dd className="m-0 text-foreground">{current === '' ? t(`${K}.currentEmpty`) : current}</dd>
      <dt className="text-muted-foreground">{t(`${K}.suggested`)}</dt>
      <dd className="m-0 font-semibold text-foreground">{intakeValueText(proposal.field, proposal.suggested.value, t)}</dd>
    </dl>
  );
}

export interface ListingIntakeRowProps {
  readonly proposal: IntakeFieldProposal;
  /** Το είδος που έχει τώρα η φόρμα — η ετικέτα εμβαδού αλλάζει για τη γη. */
  readonly propertyType: string;
  readonly checked: boolean;
  readonly onCheckedChange: (checked: boolean) => void;
  /** Μετάβαση στο πεδίο της φόρμας· `null` ⇒ το πεδίο δεν έχει θέση σε βήμα. */
  readonly onShow: (() => void) | null;
}

export function ListingIntakeRow({ proposal, propertyType, checked, onCheckedChange, onShow }: ListingIntakeRowProps) {
  const { t } = useTranslation(['property-market', 'properties-enums', 'floors']);
  const checkboxId = React.useId();
  const label = intakeFieldLabel(proposal.field, propertyType, t);
  const settled = proposal.status === 'matches';

  return (
    <li className="flex items-start gap-3 py-3">
      <Checkbox
        id={checkboxId}
        checked={checked && !settled}
        disabled={settled}
        onCheckedChange={(next) => onCheckedChange(next === true)}
        className="mt-0.5"
      />
      <article className="flex min-w-0 flex-1 flex-col gap-1">
        <header className="flex flex-wrap items-baseline gap-x-2">
          <label htmlFor={checkboxId} className="font-medium text-foreground">{label}</label>
          <span className="text-xs text-muted-foreground">{t(STATUS_KEY[proposal.status])}</span>
        </header>
        <RowValues proposal={proposal} t={t} />
        <RowEvidence proposal={proposal} t={t} />
        {proposal.sourcesDisagree && (
          <p className="m-0 text-xs text-foreground">{t(`${K}.sourcesDisagree`, { values: distinctValuesText(proposal, t) })}</p>
        )}
        {onShow !== null && (
          <button type="button" onClick={onShow} className="self-start text-xs underline">
            {t(`${K}.showInForm`)}
            <span className="sr-only"> {label}</span>
          </button>
        )}
      </article>
    </li>
  );
}
