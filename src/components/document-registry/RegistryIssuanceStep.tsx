'use client';

/**
 * @fileoverview ADR-915 §27 — **«Ανάθεση σε επαγγελματία»** μέσα στη μπάρα «Επόμενο βήμα»: ποιος προτάθηκε, τι
 *   αποφάσισε ο ιδιοκτήτης, **σε ποιον είναι η μπάλα**, και η **μία** επόμενη ενέργεια κάθε σταδίου.
 * @related registry-issuance.ts (η κρίση) · RegistryIssuanceDialogs.tsx · RegistryIssuanceHistory.tsx (προσόν + ιστορικό) ·
 *   RegistryNextStep.tsx (ο γονέας)
 * @module components/document-registry/RegistryIssuanceStep
 *
 * 🔑 **«Ανατέθηκε» ΜΟΝΟ με απόφαση ιδιοκτήτη** — και (§42) πάνω σε **προσφορά**: πρόσωπο και τιμή κρίνονται μαζί.
 * 🔑 **Ball in court** (Procore) ως **λέξη**, όχι χρώμα: «Σειρά έχει: ο ιδιοκτήτης <όνομα>».
 * 🔑 **Το προσόν λέγεται «δηλωμένο»**, και για άδεια μητρώου δίνεται ο σύνδεσμος ελέγχου (buildingcert.gr) — ποτέ
 *    υπαινιγμός ότι η εφαρμογή το επαλήθευσε.
 * 🔑 Χωρίς δικαίωμα (`canAct: false`) η γραμμή λέει την κατάσταση **χωρίς** κουμπιά (εργονομία, όχι ασφάλεια — ADR-801).
 */

import React from 'react';

import { Button } from '@/components/ui/button';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { canProposeIssuance, decisionOwnerContactIdOf } from '@/lib/document-validity/issuance-assignment';
import type { IssuanceAssignmentRecord, IssuanceDecision, IssuanceStage } from '@/lib/document-validity/issuance-assignment';
import { useIssuanceAssignmentActions } from '@/components/document-registry/issuance-assignment-context';
import { issuanceTargetOf, type RegistryIssuanceView } from '@/components/document-registry/registry-issuance';
import { registryPersonOf } from '@/components/document-registry/registry-obligors';
import { ObligorPerson } from '@/components/document-registry/registry-links';
import { RegistryIssuanceAdvanceLine } from '@/components/document-registry/RegistryIssuanceAdvanceLine';
import { RegistryIssuanceSpaceLine } from '@/components/document-registry/RegistryIssuanceSpaceLine';
import { RegistryIssuanceDocumentRequests } from '@/components/document-registry/RegistryIssuanceDocumentRequests';
import { InspectorFitLine } from '@/components/document-registry/RegistryInspectorFitLine';
import { RegistryIssuanceDelivery } from '@/components/document-registry/RegistryIssuanceDelivery';
import { RegistryIssuanceInspection } from '@/components/document-registry/RegistryIssuanceInspection';
import { RegistryIssuanceOwnerAttestation } from '@/components/document-registry/RegistryIssuanceOwnerAttestation';
import {
  IssuanceCredentialLine,
  IssuanceHistoryLines,
  registryNameOf,
  type RegistryNames,
} from '@/components/document-registry/RegistryIssuanceHistory';
import { INSPECTION_CONTACT_STAGES } from '@/lib/document-validity/issuance-inspection-contact';
import {
  IssuanceCancelDialog,
  IssuanceDecisionDialog,
  IssuanceNoticeDialog,
  IssuanceProposeDialog,
  IssuanceQuoteDialog,
  IssuanceReceiptDialog,
  IssuanceSendDialog,
} from '@/components/document-registry/RegistryIssuanceDialogs';
import { canReviseQuote, quoteTotalsOf } from '@/lib/document-validity/issuance-quote';
import { isLegacyIssuance } from '@/lib/document-validity/issuance-stage';
import { ISSUER_KEYS, REGISTRY_NS } from '@/components/document-registry/document-registry-labels';
import { professionalReferenceOf } from '@/lib/document-validity/issuance-professional';
import {
  BALL_IN_COURT_KEYS,
  ISSUANCE_KEYS,
  ISSUANCE_STAGE_KEYS,
  QUOTE_KEYS,
} from '@/components/document-registry/issuance-labels';

type Names = RegistryNames;
type Translate = ReturnType<typeof useTranslation>['t'];
type OpenState = Extract<RegistryIssuanceView['state'], { kind: 'open' }>;

/**
 * Ο ιδιοκτήτης που αποφάσισε. ADR-945 Δ3 — απόφαση ιδιώτη (`owner-self`) δεν φτάνει ποτέ σε όψη γραφείου
 * (`parseIssuanceAssignment` ⇒ `null`)· αν φτάσει, λέγεται «μη διαθέσιμος», ποτέ μαντεμένο όνομα.
 */
function deciderNameOf(t: Translate, decision: IssuanceDecision, registry: Names): string {
  const contactId = decisionOwnerContactIdOf(decision);
  return contactId === null ? t(ISSUER_KEYS.obligorUnavailable) : registryNameOf(t, contactId, registry);
}

/** Τα ονόματα των υποψηφίων — **μόνο** όσοι είναι ακόμη επαφές του μισθωτή (ξένη ≡ ανύπαρκτη). */
function candidateNames(t: Translate, view: RegistryIssuanceView, registry: Names): Record<string, string> {
  return Object.fromEntries(view.candidates
    .filter((candidate) => registryPersonOf(candidate.contactId, registry).reachable)
    .map((candidate) => [candidate.contactId, registryNameOf(t, candidate.contactId, registry)] as const));
}

/** «Σειρά έχει: ο ιδιοκτήτης Χ» — ο υπεύθυνος ονομάζεται όταν η μπάλα είναι στον ιδιοκτήτη. */
function BallInCourtLine({ state, view, registry }: { readonly state: OpenState; readonly view: RegistryIssuanceView; readonly registry: Names }): React.ReactElement {
  const { t } = useTranslation([REGISTRY_NS]);
  const leadId = view.lead?.kind === 'designated' ? view.lead.contactId : null;
  const who = state.ballInCourt === 'professional' ? professionalReferenceOf(state.record.professional) : state.ballInCourt === 'owner' ? leadId : null;
  return (
    <p className="m-0 flex flex-wrap items-baseline gap-x-2 text-sm text-foreground">
      <span>{t(ISSUANCE_KEYS.ballInCourt, { party: t(BALL_IN_COURT_KEYS[state.ballInCourt]) })}</span>
      {who === null ? null : <ObligorPerson person={registryPersonOf(who, registry)} />}
    </p>
  );
}


interface ActionsProps {
  readonly view: RegistryIssuanceView;
  readonly stage: IssuanceStage;
  readonly record: IssuanceAssignmentRecord;
  readonly registry: Names;
}

/** Πριν από την προσφορά (§42) ή σε παλιά ανάθεση (§27): αίτημα με σύνδεσμο · καταγραφή ενημέρωσης · καταγραφή απάντησης. */
function RequestActions({ view, stage, record, registry }: ActionsProps): React.ReactElement {
  const { t } = useTranslation([REGISTRY_NS]);
  const actions = useIssuanceAssignmentActions();
  const professionalName = registryNameOf(t, professionalReferenceOf(record.professional), registry);
  const legacy = isLegacyIssuance(record);
  const respond = (outcome: 'accepted' | 'declined') => actions?.act({ action: 'respond', ...issuanceTargetOf(view), outcome });
  const awaitingNotice = stage === 'proposed' || stage === 'ownerApproved';
  return (
    <>
      {awaitingNotice || (stage === 'sent' && (record.notice?.invitationId ?? null) !== null) ? (
        <IssuanceSendDialog view={view} audience="professional" recipientName={professionalName} leadId={null} resend={stage === 'sent'} />
      ) : null}
      {awaitingNotice ? <IssuanceNoticeDialog view={view} professionalName={professionalName} /> : null}
      {stage === 'sent' && !legacy ? <IssuanceQuoteDialog view={view} professionalName={professionalName} revision={false} /> : null}
      {stage === 'sent' && legacy ? (
        <Button type="button" size="sm" variant="outline" onClick={() => respond('accepted')}>{t(ISSUANCE_KEYS.accepted)}</Button>
      ) : null}
      {stage === 'sent' ? (
        <Button type="button" size="sm" variant="outline" onClick={() => respond('declined')}>{t(legacy ? ISSUANCE_KEYS.declined : QUOTE_KEYS.noQuote)}</Button>
      ) : null}
    </>
  );
}

/** §42 — με προσφορά: έγκριση από τον υπεύθυνο · αναθεώρηση μετά την αυτοψία · παραστατικό · απόσυρση. */
function QuoteActions({ view, stage, record, registry }: ActionsProps): React.ReactElement | null {
  const { t } = useTranslation([REGISTRY_NS]);
  const actions = useIssuanceAssignmentActions();
  const { quote } = record;
  if (quote === null || isLegacyIssuance(record)) return null;
  const professionalName = registryNameOf(t, professionalReferenceOf(record.professional), registry);
  const lead = view.lead?.kind === 'designated' ? { contactId: view.lead.contactId, name: registryNameOf(t, view.lead.contactId, registry) } : null;
  const unreceipted = stage === 'accepted' && record.receipt === null;
  return (
    <>
      {stage === 'quoted' && lead !== null ? (
        <IssuanceSendDialog view={view} audience="owner" recipientName={lead.name} leadId={lead.contactId} resend={record.approvalRequest !== null} />
      ) : null}
      {stage === 'quoted' ? <IssuanceDecisionDialog view={view} professionalName={professionalName} lead={lead} quoteRevision={quote.revision} /> : null}
      {unreceipted && canReviseQuote(quote) ? <IssuanceQuoteDialog view={view} professionalName={professionalName} revision /> : null}
      {unreceipted ? <IssuanceReceiptDialog view={view} totalMinor={quoteTotalsOf(quote).totalMinor} /> : null}
      {stage === 'quoted' || stage === 'accepted' ? (
        <Button type="button" size="sm" variant="outline" onClick={() => actions?.act({ action: 'respond', ...issuanceTargetOf(view), outcome: 'declined' })}>
          {t(QUOTE_KEYS.withdrawn)}
        </Button>
      ) : null}
    </>
  );
}

/** Οι επόμενες ενέργειες κάθε σταδίου (+ ακύρωση). Κανένα κουμπί για πράξη που ο μειωτής θα αρνιόταν. */
function StageActions(props: ActionsProps): React.ReactElement {
  const { t } = useTranslation([REGISTRY_NS]);
  const { view, stage, registry } = props;
  return (
    <div className="flex flex-wrap gap-2">
      <RequestActions {...props} />
      <QuoteActions {...props} />
      {stage === 'proposed' || stage === 'declined' ? (
        <IssuanceProposeDialog view={view} names={candidateNames(t, view, registry)} trigger="proposeOther" />
      ) : null}
      <IssuanceCancelDialog view={view} />
    </div>
  );
}

function OpenAssignment({ view, state, registry }: { readonly view: RegistryIssuanceView; readonly state: OpenState; readonly registry: Names }): React.ReactElement {
  const { t } = useTranslation([REGISTRY_NS]);
  const actions = useIssuanceAssignmentActions();
  const saving = actions?.pending.has(view.key) ?? false;
  return (
    <section aria-label={t(ISSUANCE_KEYS.heading)} className="flex flex-col gap-1.5 rounded-md border border-border p-3">
      <p className="m-0 text-sm font-medium text-foreground">{t(ISSUANCE_STAGE_KEYS[state.stage])}</p>
      <p className="m-0 flex flex-wrap items-baseline gap-x-2 text-sm text-foreground">
        <span className="text-muted-foreground">{t(ISSUANCE_KEYS.professional)}</span>
        <ObligorPerson person={registryPersonOf(professionalReferenceOf(state.record.professional), registry)} />
      </p>
      <IssuanceCredentialLine host="office" record={state.record} space={view.space} />
      {/* §40.7 Φ3 — καλύπτει η τάξη του αυτό το ακίνητο; (προειδοποίηση, ποτέ μπλοκ) */}
      <InspectorFitLine kind={view.kind} fit={view.inspectorFit?.[professionalReferenceOf(state.record.professional)]} />
      <BallInCourtLine state={state} view={view} registry={registry} />
      {/* §39 — μετά το «Αναλαμβάνω»: μπήκε ο επαγγελματίας στον χώρο της ανάθεσης; */}
      {state.stage === 'accepted' ? <RegistryIssuanceSpaceLine view={view} /> : null}
      {/* ADR-943 Φ5β2 — πού είναι η προκαταβολή · αίτημα πληρωμής / νέος σύνδεσμος στον ιδιοκτήτη. */}
      {state.stage === 'accepted' && state.record.decision !== null ? (
        <RegistryIssuanceAdvanceLine view={view} record={state.record} ownerName={deciderNameOf(t, state.record.decision, registry)} />
      ) : null}
      {/* ADR-942 Φ1 — τι ζήτησε ο μηχανικός· ανέβασμα κατευθείαν στον φάκελο του ακινήτου (θεματοφυλακή του κατόχου). */}
      {state.stage === 'accepted' ? <RegistryIssuanceDocumentRequests view={view} canAct={(actions?.canAct ?? false) && !saving} /> : null}
      {/* §45 Φ2 — έως πότε · καθυστερεί · προλαβαίνει την υπογραφή · ορισμός/αλλαγή προθεσμίας. */}
      {view.delivery === null ? null : (
        <RegistryIssuanceDelivery
          view={view} status={view.delivery} record={state.record}
          professionalName={registryNameOf(t, professionalReferenceOf(state.record.professional), registry)} canAct={(actions?.canAct ?? false) && !saving}
        />
      )}
      {/* §45.15 — με ποιον κλείνει ο μηχανικός την αυτοψία (ό,τι θα δει στον χώρο του μετά την ανάληψη). */}
      {INSPECTION_CONTACT_STAGES.includes(state.stage) ? (
        <RegistryIssuanceInspection view={view} record={state.record} registry={registry} canAct={(actions?.canAct ?? false) && !saving} />
      ) : null}
      {/* §45.15 (1β-γ-2) — ό,τι δήλωσε ο ιδιοκτήτης στην έγκριση και περιμένει το γραφείο (διόρθωση ΑΦΜ · «λείπει κάποιος»). */}
      <RegistryIssuanceOwnerAttestation view={view} record={state.record} registry={registry} canAct={(actions?.canAct ?? false) && !saving} />
      <IssuanceHistoryLines record={state.record} registry={registry} />
      {saving ? <span role="status" className="text-xs text-muted-foreground">{t(ISSUANCE_KEYS.saving)}</span> : null}
      {actions?.canAct && !saving ? <StageActions view={view} stage={state.stage} record={state.record} registry={registry} /> : null}
    </section>
  );
}

/** Καμία ενεργή ανάθεση: «Ανάθεση σε επαγγελματία» — και, αν υπήρξε, τι έγινε με την προηγούμενη. */
function NoAssignment({ view, registry }: { readonly view: RegistryIssuanceView; readonly registry: Names }): React.ReactElement {
  const { t } = useTranslation([REGISTRY_NS]);
  const actions = useIssuanceAssignmentActions();
  const last = view.state.kind === 'none' ? view.state : null;
  const lastName = last?.last === null || last === null ? null : registryNameOf(t, professionalReferenceOf(last.last.professional), registry);
  // ADR-943 Φ5γ — ζουν ακόμη χρήματα στην ακυρωμένη ανάθεση: η γραμμή προκαταβολής μένει, η νέα πρόταση περιμένει.
  const moneyRecord = last?.last != null && !canProposeIssuance(view.state) ? last.last : null;
  return (
    <>
      {actions?.canAct && moneyRecord === null ? <IssuanceProposeDialog view={view} names={candidateNames(t, view, registry)} trigger="assign" /> : null}
      {moneyRecord?.decision != null ? (
        <RegistryIssuanceAdvanceLine view={view} record={moneyRecord} ownerName={deciderNameOf(t, moneyRecord.decision, registry)} />
      ) : null}
      <p className="m-0 text-xs text-muted-foreground">{t(ISSUANCE_KEYS.assignHint)}</p>
      {lastName === null ? null : (
        <p className="m-0 text-xs text-muted-foreground">{t(last?.fulfilled ? ISSUANCE_KEYS.lastFulfilled : ISSUANCE_KEYS.lastClosed, { name: lastName })}</p>
      )}
    </>
  );
}

export interface RegistryIssuanceStepProps {
  readonly view: RegistryIssuanceView | 'unavailable';
  readonly registry: Names;
}

export function RegistryIssuanceStep({ view, registry }: RegistryIssuanceStepProps): React.ReactElement {
  const { t } = useTranslation([REGISTRY_NS]);
  if (view === 'unavailable') {
    return <li><p className="m-0 text-xs text-muted-foreground">{t(ISSUANCE_KEYS.unavailable)}</p></li>;
  }
  return (
    <li className="flex flex-col gap-1">
      {view.state.kind === 'open'
        ? <OpenAssignment view={view} state={view.state} registry={registry} />
        : <NoAssignment view={view} registry={registry} />}
    </li>
  );
}
