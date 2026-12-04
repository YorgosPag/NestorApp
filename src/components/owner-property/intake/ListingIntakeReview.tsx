'use client';

/**
 * @fileoverview **«Τι βρήκαμε»** — η πρόταση ανά πεδίο, η επιλογή του ανθρώπου, η εφαρμογή και η αναίρεση (ADR-960 Φ3).
 * @module components/owner-property/intake/ListingIntakeReview
 * @related `./ListingIntakeRow.tsx` · `./useListingIntake.ts` · `lib/owner-property/listing-intake-merge.ts`
 *
 * 🔑 **Προεπιλεγμένα μόνο τα κενά πεδία** (`fillableIntakeFieldsOf`): ό,τι διαφωνεί με τον άνθρωπο μένει **ατσέκαρτο** —
 * θέλει δικό του πάτημα (Α2). Τίποτα δεν γράφεται πριν το «Εφαρμογή» (Power Apps · SAP Fiori: αποδοχή ανά πεδίο).
 * 🔑 **Οι συνέπειες λέγονται ΠΡΙΝ το πάτημα** («θα επιλεγεί και η Πώληση» · «θα σβηστεί το σημείο στον χάρτη»).
 * 🔑 **«Δες το στη φόρμα»** = ο ΙΔΙΟΣ εντοπιστής με τη λίστα ελλείψεων (`locateIssue` → `issueLocation`): βήμα + πεδίο.
 */

import React from 'react';

import { OFFER_KIND_I18N_KEYS } from '@/components/mandate/offer-kind-labels';
import { Button } from '@/components/ui/button';
import { useTranslation, type Translate } from '@/i18n/hooks/useTranslation';
import { fillableIntakeFieldsOf, type IntakeAcceptanceEffects } from '@/lib/owner-property/listing-intake-merge';
import {
  LISTING_INTAKE_FIELDS,
  type ListingIntakeField,
  type ListingIntakeProposal,
} from '@/lib/owner-property/listing-intake-proposal';

import type { ListingIntakeReviewProps } from './listing-intake-surface-props';
import { ListingIntakeRow } from './ListingIntakeRow';

const K = 'property-market:offer.intake';

function EffectsNote({ effects, t }: { readonly effects: IntakeAcceptanceEffects; readonly t: Translate }) {
  const kinds = effects.addedOfferKinds.map((kind) => t(OFFER_KIND_I18N_KEYS[kind])).join(' · ');
  if (kinds === '' && !effects.clearsPlacePoint) return null;
  return (
    <ul className="m-0 list-disc pl-5 text-xs text-foreground">
      {kinds !== '' && <li>{t(`${K}.effects.addsOfferKinds`, { kinds })}</li>}
      {effects.clearsPlacePoint && <li>{t(`${K}.effects.clearsPlacePoint`)}</li>}
    </ul>
  );
}

function AppliedNote({ onUndo, t }: { readonly onUndo: () => void; readonly t: Translate }) {
  return (
    <p className="m-0 flex flex-wrap items-center gap-2 text-sm text-foreground" role="status">
      {t(`${K}.applied`)}
      <button type="button" onClick={onUndo} className="text-sm underline">{t(`${K}.undo`)}</button>
    </p>
  );
}

/** Οι επιλογές του ανθρώπου — αρχίζουν από τα κενά πεδία της πρότασης που μόλις ήρθε. */
function useIntakeSelection(proposal: ListingIntakeProposal) {
  const [selected, setSelected] = React.useState<ReadonlySet<ListingIntakeField>>(
    () => new Set(fillableIntakeFieldsOf(proposal)),
  );
  const toggle = React.useCallback((field: ListingIntakeField, checked: boolean) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (checked) next.add(field);
      else next.delete(field);
      return next;
    });
  }, []);
  // Μόνο όσα μπορούν ακόμη να αλλάξουν κάτι (ό,τι έγινε «ίδιο» δεν εφαρμόζεται ξανά).
  const chosen = LISTING_INTAKE_FIELDS.filter((field) => selected.has(field) && proposal.fields[field]?.status !== 'matches');
  return { selected, toggle, chosen };
}

export function ListingIntakeReview({ intake, proposal, propertyType, locate }: ListingIntakeReviewProps) {
  const { t } = useTranslation(['property-market']);
  const { selected, toggle, chosen } = useIntakeSelection(proposal);
  const rows = LISTING_INTAKE_FIELDS.flatMap((field) => {
    const fieldProposal = proposal.fields[field];
    return fieldProposal === undefined ? [] : [fieldProposal];
  });

  if (rows.length === 0) return <p className="m-0 text-sm text-foreground">{t(`${K}.nothingFound`)}</p>;
  return (
    <section className="flex flex-col gap-2" aria-label={t(`${K}.review.heading`)}>
      <p className="m-0 text-sm text-muted-foreground">{t(`${K}.review.lead`)}</p>
      <ul className="m-0 flex list-none flex-col divide-y divide-border p-0">
        {rows.map((row) => (
          <ListingIntakeRow
            key={row.field}
            proposal={row}
            propertyType={propertyType}
            checked={selected.has(row.field)}
            onCheckedChange={(checked) => toggle(row.field, checked)}
            onShow={locate?.(row.field) ?? null}
          />
        ))}
      </ul>
      <EffectsNote effects={intake.effectsOf(chosen)} t={t} />
      <footer className="flex flex-wrap items-center gap-3">
        <Button type="button" disabled={chosen.length === 0} onClick={() => intake.apply(chosen)}>
          {t(`${K}.apply`, { count: chosen.length })}
        </Button>
        {intake.canUndo && <AppliedNote onUndo={intake.undo} t={t} />}
      </footer>
    </section>
  );
}
