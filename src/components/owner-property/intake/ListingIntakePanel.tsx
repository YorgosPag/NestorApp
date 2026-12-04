'use client';

/**
 * @fileoverview **«Έχετε ήδη στοιχεία;»** — η προαιρετική πρώτη στρώση πάνω από τα βήματα (ADR-960 Φ3, Α1).
 * @module components/owner-property/intake/ListingIntakePanel
 * @related `./useListingIntake.ts` (η μηχανή) · `./ListingIntakeReview.tsx` (η πρόταση) ·
 *   `components/voice-input/VoiceMicButton.tsx` (φωνή, `skipPolish`) · ADR-960 §4
 *
 * 🔑 **Στρώση, όχι αντικατάσταση (Α1)**: όποιος την προσπερνά βλέπει τη φόρμα ακριβώς όπως πριν· κρύβεται με ένα πάτημα.
 * 🔑 **Φωνή → ΟΡΑΤΟ κείμενο, χωρίς «γυάλισμα»** (`skipPolish`): το polish ξαναγράφει τα λόγια του ανθρώπου, και τότε
 *   το απόσπασμα κάθε πρότασης δεν θα υπήρχε πια κατά λέξη στο κείμενο που είδε. Ο άνθρωπος διορθώνει **πριν** ζητήσει.
 * 🔑 **Άρνηση ≠ αδιέξοδο (Α8)**: όριο, κόστος ή αστοχία λέγονται ήπια, και η φόρμα συνεχίζει κανονικά.
 * 🔑 **ΠΕΑ (Α3)**: η κλάση **δεν** προτείνεται ποτέ από κείμενο — ο άνθρωπος οδηγείται στην υπάρχουσα εισαγωγή του
 *   πιστοποιητικού, με τον ίδιο εντοπιστή που χρησιμοποιεί η λίστα ελλείψεων.
 */

import React from 'react';
import { useFormContext, useWatch } from 'react-hook-form';

import type { LocateFormIssue } from '@/components/shared/forms/FormIssues';
import { Button } from '@/components/ui/button';
import { SectionFrame } from '@/components/ui/section-frame';
import { Textarea } from '@/components/ui/textarea';
import { VoiceMicButton } from '@/components/voice-input/VoiceMicButton';
import { AI_COST_CONFIG } from '@/config/ai-analysis-config';
import { useTranslation, type Translate } from '@/i18n/hooks/useTranslation';
import type { OwnerPropertyFormValues } from '@/lib/owner-property/owner-property-form-values';
import type { ListingIntakeRefusal } from '@/services/listing-intake/listing-intake-contract';

// ADR-744 §27 — η πρόταση αποδίδεται μόνο αφού απαντήσει η AI: όριο κώδικα, όχι στο slice της πρώτης φόρτωσης.
import { LazyListingIntakeReview } from './listing-intake-surfaces';
import { useListingIntake, type ListingIntake } from './useListingIntake';

const K = 'property-market:offer.intake';
const MAX_CHARS = AI_COST_CONFIG.LIMITS.LISTING_INTAKE_MAX_TEXT_CHARS;

/** Ο λόγος της άρνησης σε λέξεις — ο άνθρωπος μαθαίνει αν αξίζει να ξαναδοκιμάσει αύριο ή τώρα. */
const REFUSAL_KEY: Readonly<Record<ListingIntakeRefusal, string>> = {
  'daily-limit': `${K}.refused.dailyLimit`,
  'allowance-unverifiable': `${K}.refused.unavailable`,
  'cost-unknown': `${K}.refused.unavailable`,
  'call-cost-exceeds-cap': `${K}.refused.tooLong`,
  unavailable: `${K}.refused.unavailable`,
};

function IntakeComposer({ intake, t }: { readonly intake: ListingIntake; readonly t: Translate }) {
  const textId = React.useId();
  const busy = intake.state.kind === 'requesting';
  const proposed = intake.state.kind === 'ready';
  return (
    <>
      <label htmlFor={textId} className="text-sm font-medium text-foreground">{t(`${K}.textLabel`)}</label>
      <p className="m-0 flex items-start gap-2">
        <Textarea
          id={textId}
          value={intake.text}
          onChange={(event) => intake.setText(event.target.value)}
          maxLength={MAX_CHARS}
          rows={3}
          placeholder={t(`${K}.placeholder`)}
          className="flex-1"
        />
        <VoiceMicButton onResult={intake.appendTranscript} skipPolish disabled={busy} />
      </p>
      <p className="m-0 text-xs text-muted-foreground">
        {intake.medium === 'voice' ? `${t(`${K}.voiceNote`)} · ` : ''}
        {t(`${K}.chars`, { used: intake.text.length, max: MAX_CHARS })}
      </p>
      <Button type="button" className="self-start" disabled={busy || intake.text.trim() === ''} onClick={intake.request}>
        {busy ? t(`${K}.proposing`) : t(proposed ? `${K}.proposeAgain` : `${K}.propose`)}
      </Button>
    </>
  );
}

/** Ό,τι απάντησε η πρόταση — μήνυμα άρνησης, αστοχίας, ή η ίδια η πρόταση. */
function IntakeOutcome({
  intake,
  locate,
  t,
}: {
  readonly intake: ListingIntake;
  readonly locate: LocateFormIssue | undefined;
  readonly t: Translate;
}) {
  const { control } = useFormContext<OwnerPropertyFormValues>();
  const propertyType = useWatch({ control, name: 'type' });
  const { state, proposal } = intake;
  if (state.kind === 'refused' || state.kind === 'failed') {
    const reason = state.kind === 'refused' ? t(REFUSAL_KEY[state.reason]) : t(`${K}.failed`);
    return <p className="m-0 text-sm text-foreground" role="status">{`${reason} ${t(`${K}.fillNormally`)}`}</p>;
  }
  if (state.kind !== 'ready' || proposal === null) return null;
  return (
    <>
      {intake.textChangedSinceProposal && <p className="m-0 text-xs text-foreground">{t(`${K}.textChanged`)}</p>}
      <LazyListingIntakeReview key={state.round} intake={intake} proposal={proposal} propertyType={propertyType} locate={locate} />
    </>
  );
}

function EnergyNote({ locate, t }: { readonly locate: LocateFormIssue | undefined; readonly t: Translate }) {
  const go = locate?.('energy') ?? null;
  return (
    <p className="m-0 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      {t(`${K}.energy.note`)}
      {go !== null && (
        <button type="button" onClick={go} className="text-xs underline">{t(`${K}.energy.go`)}</button>
      )}
    </p>
  );
}

export interface ListingIntakePanelProps {
  /** Ο εντοπιστής των βημάτων (ADR-959 §4.3): όνομα πεδίου → βήμα + εστίαση. */
  readonly locate: LocateFormIssue | undefined;
  /** Υπάρχει βήμα ΠΕΑ γι' αυτό το είδος/διάθεση (ο ΕΝΑΣ κριτής: `ownerListingSectionApplies`). */
  readonly energyApplies: boolean;
}

export function ListingIntakePanel({ locate, energyApplies }: ListingIntakePanelProps) {
  const { t } = useTranslation(['property-market']);
  const intake = useListingIntake();
  const [open, setOpen] = React.useState(true);
  const bodyId = React.useId();
  const toggle = (
    <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-controls={bodyId} className="text-sm underline">
      {open ? t(`${K}.collapse`) : t(`${K}.expand`)}
    </button>
  );
  return (
    <SectionFrame title={t(`${K}.legend`)} headingLevel="h2" titleSize="sm" description={t(`${K}.help`)} actions={toggle} gap={2}>
      <section id={bodyId} hidden={!open} className={open ? 'flex flex-col gap-2' : 'hidden'} aria-live="polite">
        <IntakeComposer intake={intake} t={t} />
        <IntakeOutcome intake={intake} locate={locate} t={t} />
        {energyApplies && <EnergyNote locate={locate} t={t} />}
      </section>
    </SectionFrame>
  );
}
