'use client';

/**
 * @fileoverview **Η ΚΑΤΑΧΩΡΗΣΗ ΑΚΙΝΗΤΟΥ ΣΕ ΒΗΜΑΤΑ** — [Εντολή] → Βασικά → Διάθεση → Τοποθεσία → Μέσα → Έλεγχος.
 * @related ADR-959 · ADR-946 §3.4 (μητρώο ενοτήτων) · ADR-777 §8.33 (εντολή γραφείου)
 * @module components/owner-property/form/owner-listing-creation-steps
 *
 * 🔑 **Τα βήματα ΕΙΝΑΙ οι ενότητες του μητρώου** ({@link OWNER_LISTING_CREATION_ORDER}) — καμία δεύτερη λίστα. Το
 * βήμα «Εντολή» προστίθεται μόνο για το γραφείο (το `mandate` είναι ήδη ο διακρίτης των δύο πορτών), και το
 * «Έλεγχος» κλείνει τη ροή (GOV.UK «Check answers»: κάθε βήμα με τη σύνοψή του και «Αλλαγή», και η λίστα ελλείψεων).
 *
 * 🔑 **Σε ποιο βήμα — και σε ποιο πεδίο — ανήκει ένα λάθος** το λέει ο **υπάρχων** χάρτης {@link issueLocation} —
 * ίδια απάντηση με το «λείπει κάτι εκεί» της επεξεργασίας ανά ενότητα. Για την εντολή, τα `MANDATE_FORM_BLOCKERS`.
 * Από τον ίδιο χάρτη βγαίνουν **και** τα σήματα των βημάτων **και** οι σύνδεσμοι της λίστας ελλείψεων (§4.3).
 *
 * 🔑 **Η σύνοψη κάθε βήματος** = η **ίδια** συνάρτηση με τη σελίδα της αγγελίας ({@link ownerListingSectionSummary}),
 * πάνω στο προσχέδιο όπως είναι τώρα (§4.2) — ο άνθρωπος βλέπει πριν καταχωρήσει ό,τι θα δει μετά.
 *
 * ⚠️ **Τα βήματα μένουν ΤΟΠΟΘΕΤΗΜΕΝΑ, κρυμμένα** (`hidden`), όχι αποσυναρμολογημένα: ανέβασμα αρχείου σε εξέλιξη,
 * χάρτης και τοπική κατάσταση πεδίων δεν χάνονται όταν ο άνθρωπος πάει σε άλλο βήμα.
 */

import React from 'react';

import { StepRail, type StepRailStatus } from '@/components/ui/step-rail';
import { SectionNavList, type SectionEntry } from '@/core/layouts';
import type { DraftFormSteps } from '@/components/shared/forms/DraftFormShell';
import type { LocateFormIssue } from '@/components/shared/forms/FormIssues';
import { useFormSteps, type FormSteps } from '@/components/shared/forms/useFormSteps';
import { useTranslation, type Translate } from '@/i18n/hooks/useTranslation';
import type { DraftFormValidation } from '@/lib/forms/draft-validation';
import { MANDATE_FORM_BLOCKERS } from '@/lib/mandate/mandate-form-values';
import type { OfferFormTarget } from '@/lib/owner-property/owner-property-routes';
import type { OwnerPropertyDraft } from '@/types/owner-property';
import type { EnergyCertificateSubject } from '@/lib/energy-certificate/energy-certificate';

import { ownerListingSectionLabel, ownerListingSectionSummary } from '../owner-listing-section-entries';
import { useOfferFormTargetFocus, type OfferFormFocusRequest } from './offer-form-target-focus';
import {
  issueLocation,
  OWNER_LISTING_CREATION_ORDER,
  ownerListingSectionApplies,
  type OwnerListingEditSectionId,
} from './owner-listing-edit-sections';

const NS = 'property-market';
const K = 'property-market:offer.form.steps';

export type OwnerListingCreationStepId = OwnerListingEditSectionId | 'mandate' | 'review';

type IssueValidation = DraftFormValidation<unknown, string, string>;

/** Πού οδηγεί μια έλλειψη: το βήμα, και όπου υπάρχει, το πεδίο. */
interface StepLocation {
  readonly step: OwnerListingCreationStepId;
  readonly target: OfferFormTarget | null;
}

export interface OwnerListingCreationInput {
  /** Φόρμα του γραφείου ⇒ προηγείται το βήμα «Εντολή». */
  readonly brokered: boolean;
  readonly validation: IssueValidation;
  /** Το προσχέδιο όπως είναι τώρα (`null` ⇒ δεν διαβάζεται ως σχήμα) — για τις συνόψεις του ελέγχου. */
  readonly preview: OwnerPropertyDraft | null;
  /** Η φόρμα έχει φάκελο (ADR-866) ⇒ τα αρχεία μετρούν από τα `publishedFileIds`. */
  readonly hasDossier: boolean;
  /** Η γραμμή του βήματος «Εντολή» (μόνο για το γραφείο). */
  readonly mandateSummary: string | null;
  /** Είδος + επιλεγμένες διαθέσεις — κρίνουν αν υπάρχει βήμα «Ενεργειακό πιστοποιητικό» (ADR-777 §8.94.11). */
  readonly sectionSubject: EnergyCertificateSubject;
}

export interface OwnerListingCreationSteps {
  readonly chrome: DraftFormSteps;
  /** Το ορατό βήμα — οι υπόλοιπες ενότητες μένουν τοποθετημένες, κρυμμένες. */
  readonly isVisible: (id: OwnerListingCreationStepId) => boolean;
  readonly review: React.ReactNode;
  /** Το δοχείο των πεδίων — εκεί αναζητείται το πεδίο μιας έλλειψης για εστίαση. */
  readonly fieldsRef: React.RefObject<HTMLDivElement | null>;
}

function stepIdsOf(brokered: boolean, subject: EnergyCertificateSubject): readonly OwnerListingCreationStepId[] {
  // 🔑 Ο ΕΝΑΣ κριτής των ενοτήτων — ένα οικόπεδο δεν έχει βήμα ΠΕΑ, ούτε σήμα «λείπει» για ερώτηση που δεν τίθεται.
  const sections: readonly OwnerListingCreationStepId[] = OWNER_LISTING_CREATION_ORDER.filter((id) =>
    ownerListingSectionApplies(id, subject),
  );
  return brokered ? ['mandate', ...sections, 'review'] : [...sections, 'review'];
}

function stepLabel(id: OwnerListingCreationStepId, t: Translate): string {
  if (id === 'mandate') return t(`${K}.mandate`);
  if (id === 'review') return t(`${K}.review`);
  return ownerListingSectionLabel(id, t);
}

/** Η εντολή πρώτα (δικό της λεξιλόγιο), μετά ο **ένας** χάρτης των ενοτήτων. */
function stepLocationOf(issue: string): StepLocation | null {
  if ((MANDATE_FORM_BLOCKERS as readonly string[]).includes(issue)) return { step: 'mandate', target: null };
  const location = issueLocation(issue);
  return location === null ? null : { step: location.section, target: location.target };
}

function issuesOf(validation: IssueValidation): readonly string[] {
  return validation.kind === 'ready' ? [] : [...validation.blockers, ...validation.violations, ...validation.malformed];
}

/** Τα βήματα που θέλουν προσοχή — από τον **ίδιο** χάρτη με τους συνδέσμους της λίστας, ποτέ δεύτερη κρίση. */
function stepsWithIssues(validation: IssueValidation): ReadonlySet<OwnerListingCreationStepId> {
  const owners = new Set<OwnerListingCreationStepId>();
  for (const issue of issuesOf(validation)) {
    const location = stepLocationOf(issue);
    if (location !== null) owners.add(location.step);
  }
  return owners;
}

/** ✓ μόνο αφού ο άνθρωπος **άφησε** το βήμα χωρίς ελλείψεις· ⚠ αφού το άφησε με ελλείψεις· αλλιώς εκκρεμεί. */
function statusOf(
  id: OwnerListingCreationStepId,
  steps: FormSteps<OwnerListingCreationStepId>,
  issues: ReadonlySet<OwnerListingCreationStepId>,
): StepRailStatus {
  if (id === 'review' || !steps.hasVisited(id)) return 'pending';
  return issues.has(id) ? 'attention' : 'done';
}

/**
 * «Πήγαινε στην έλλειψη»: ανοίγει το βήμα της και ζητά εστίαση στο πεδίο της. Χωρίς πεδίο, την εστίαση την παίρνει ο
 * τίτλος του βήματος (το κέλυφος το κάνει σε κάθε αλλαγή βήματος). Ο μετρητής `nonce` ξαναζητά εστίαση ακόμη κι αν
 * ο άνθρωπος πατήσει δύο φορές την ίδια έλλειψη.
 */
function useIssueLocator(steps: FormSteps<OwnerListingCreationStepId>): {
  readonly locate: LocateFormIssue;
  readonly fieldsRef: React.RefObject<HTMLDivElement | null>;
} {
  const fieldsRef = React.useRef<HTMLDivElement | null>(null);
  const [request, setRequest] = React.useState<OfferFormFocusRequest | null>(null);
  useOfferFormTargetFocus(fieldsRef, request);
  const { goTo } = steps;

  const locate = React.useCallback<LocateFormIssue>(
    (issue) => {
      const location = stepLocationOf(issue);
      if (location === null) return null;
      return () => {
        goTo(location.step);
        const { target } = location;
        if (target !== null) setRequest((previous) => ({ target, nonce: (previous?.nonce ?? 0) + 1 }));
      };
    },
    [goTo],
  );
  return { locate, fieldsRef };
}

export function useOwnerListingCreationSteps(input: OwnerListingCreationInput): OwnerListingCreationSteps {
  const { t } = useTranslation([NS]);
  const ids = stepIdsOf(input.brokered, input.sectionSubject);
  const steps = useFormSteps(ids, ids[0] ?? 'review');
  const { locate, fieldsRef } = useIssueLocator(steps);
  const issues = stepsWithIssues(input.validation);
  const railSteps = steps.ids.map((id): CreationRailStep => {
    const status = statusOf(id, steps, issues);
    return { id, label: stepLabel(id, t), status, statusLabel: t(`${K}.status.${status}`) };
  });

  return {
    chrome: {
      rail: <StepRail steps={railSteps} currentId={steps.current} onSelect={steps.goTo} ariaLabel={t(`${K}.navLabel`)} />,
      outline: <CreationOutline railSteps={railSteps} steps={steps} input={input} t={t} />,
      heading: t(`${K}.heading`, {
        current: steps.index + 1,
        total: steps.ids.length,
        label: stepLabel(steps.current, t),
      }),
      isFirst: steps.isFirst,
      isLast: steps.isLast,
      onPrev: steps.prev,
      onNext: steps.next,
      prevLabel: t(`${K}.prev`),
      nextLabel: t(`${K}.next`),
      locateIssue: locate,
    },
    isVisible: (id) => steps.current === id,
    review: <CreationReview steps={steps} issues={issues} input={input} t={t} />,
    fieldsRef,
  };
}

/** Ένα βήμα όπως το δείχνει η ράγα — η ΜΙΑ κρίση κατάστασης, που τη μοιράζονται ράγα και κάθετη λίστα. */
interface CreationRailStep {
  readonly id: OwnerListingCreationStepId;
  readonly label: string;
  readonly status: StepRailStatus;
  readonly statusLabel: string;
}

/**
 * ADR-959 §6 — **τα ΙΔΙΑ βήματα, ως κάθετη λίστα του desktop**: ετικέτα + ζωντανή σύνοψη (η ίδια συνάρτηση με τη
 * σελίδα της αγγελίας και τον έλεγχο) + το σήμα της ράγας. Το `SectionNavList` της σελίδας της αγγελίας (ADR-946) —
 * ο άνθρωπος βλέπει το ίδιο σχήμα πριν και μετά την καταχώρηση. Καμία δεύτερη κρίση κατάστασης.
 */
function CreationOutline({
  railSteps,
  steps,
  input,
  t,
}: {
  readonly railSteps: readonly CreationRailStep[];
  readonly steps: FormSteps<OwnerListingCreationStepId>;
  readonly input: OwnerListingCreationInput;
  readonly t: Translate;
}): React.ReactElement {
  const entries = railSteps.map((step, index): SectionEntry => {
    const summary = summaryOf(step.id, input, t);
    return {
      id: step.id,
      label: step.label,
      ...(summary === null ? {} : { summary }),
      step: { index, status: step.status, statusLabel: step.statusLabel },
    };
  });
  const select = (sectionId: string): void => {
    const id = steps.ids.find((candidate) => candidate === sectionId);
    if (id !== undefined) steps.goTo(id);
  };
  return <SectionNavList sections={entries} currentId={steps.current} onSelect={select} ariaLabel={t(`${K}.navLabel`)} />;
}

/** Η γραμμή ενός βήματος στον έλεγχο — ό,τι θα δει ο κόσμος, όχι «συμπληρώθηκε». `null` ⇒ τίποτα να πει ακόμη. */
function summaryOf(id: OwnerListingCreationStepId, input: OwnerListingCreationInput, t: Translate): string | null {
  if (id === 'review') return null;
  if (id === 'mandate') return input.mandateSummary;
  if (input.preview === null) return null;
  return ownerListingSectionSummary(id, { listing: input.preview, hasDossier: input.hasDossier }, t);
}

/**
 * **Ο έλεγχος πριν από την καταχώρηση** (GOV.UK «Check answers»): κάθε βήμα με τη σύνοψή του, την κατάστασή του και
 * «Αλλαγή». Η λίστα ελλείψεων ακολουθεί από κάτω (το κέλυφος τη δείχνει στο τελευταίο βήμα, με συνδέσμους).
 */
function CreationReview({
  steps,
  issues,
  input,
  t,
}: {
  readonly steps: FormSteps<OwnerListingCreationStepId>;
  readonly issues: ReadonlySet<OwnerListingCreationStepId>;
  readonly input: OwnerListingCreationInput;
  readonly t: Translate;
}): React.ReactElement {
  const reviewed = steps.ids.filter((id) => id !== 'review');
  return (
    <section className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">{t(`${K}.reviewLead`)}</p>
      <dl className="m-0 flex flex-col divide-y divide-border rounded-md border border-border">
        {reviewed.map((id) => (
          <ReviewRow
            key={id}
            label={stepLabel(id, t)}
            summary={summaryOf(id, input, t)}
            status={issues.has(id) ? t(`${K}.reviewAttention`) : t(`${K}.reviewReady`)}
            changeLabel={t(`${K}.change`)}
            onChange={() => steps.goTo(id)}
          />
        ))}
      </dl>
    </section>
  );
}

function ReviewRow({
  label,
  summary,
  status,
  changeLabel,
  onChange,
}: {
  readonly label: string;
  readonly summary: string | null;
  readonly status: string;
  readonly changeLabel: string;
  readonly onChange: () => void;
}): React.ReactElement {
  return (
    <div className="flex flex-wrap items-start gap-3 p-3">
      <dt className="w-full font-medium text-foreground sm:w-40 sm:shrink-0">{label}</dt>
      <dd className="m-0 flex min-w-0 flex-1 flex-col gap-1">
        {summary !== null && summary !== '' && <span className="text-sm text-foreground">{summary}</span>}
        <span className="text-sm text-muted-foreground">{status}</span>
      </dd>
      <dd className="m-0">
        <button type="button" onClick={onChange} className="text-sm underline">
          {changeLabel}
          <span className="sr-only"> {label}</span>
        </button>
      </dd>
    </div>
  );
}
