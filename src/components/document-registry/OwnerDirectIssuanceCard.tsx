'use client';

/**
 * @fileoverview ADR-945 §8.4 Φ3α — **η απευθείας ανάθεση του ιδιώτη στην κάρτα της μόνιμης υποχρέωσης**: «Ανάθεση στον
 *   δικό μου επαγγελματία» όταν δεν υπάρχει ανοιχτή, αλλιώς η κατάσταση — επαγγελματίας · στάδιο · **σε ποιον η μπάλα** ·
 *   τι έγινε ως τώρα (σύνδεσμος · παράδοση email · υπενθυμίσεις · προσφορά · απάντηση) — και η **μία** επόμενη πράξη.
 * @related owner-direct-issuance-context.ts (δεδομένα + πράξεις) · OwnerDirectAssignForm.tsx (η φόρμα) ·
 *   RegistryIssuanceHistory.tsx (προσόν + ιστορικό — ΙΔΙΑ με την κάρτα του γραφείου) · owner-property/owner-issuance-labels.ts
 *   (στάδια + μπάλα στη φωνή του ιδιώτη) · RegistryIssuanceAccessCode.tsx (η μία εμφάνιση του κωδικού §29)
 * @module components/document-registry/OwnerDirectIssuanceCard
 *
 * 🏆 **Jobber / Housecall Pro** δείχνουν «στάλθηκε · άνοιξε»· εδώ και **αν το email έφτασε ή επέστρεψε** (webhook §30),
 *    πότε φεύγει η επόμενη υπενθύμιση (§31), και η προσφορά με τους όρους της — στον ίδιο τόπο με την υποχρέωση.
 * 🔑 **«Σειρά σας» μόνο με κουμπί** (`OWNER_BALL`): στο `quoted` η μπάλα είναι του ιδιώτη ⇒ «Αποδοχή» / «Απόρριψη»
 *    της αναθεώρησης που **βλέπει** (`quoteRevision`, ο μειωτής αρνείται άλλη).
 * 🔑 Ο διάλογος της ανάθεσης ζει σε **σταθερή θέση**: μετά την αποστολή η κάρτα αλλάζει μορφή (κουμπί ⇒ κατάσταση), και
 *    ο κωδικός §29 πρέπει να μείνει ορατός ως το «Έγινε».
 * 🔑 Καμία πράξη που δεσμεύει χωρίς δεύτερο πάτημα (`ConfirmDialog`). Χωρίς δικαίωμα ⇒ η κατάσταση **χωρίς** κουμπιά.
 */

import React, { useState } from 'react';

import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { DocumentKind } from '@/config/document-validity/document-validity';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import type { OwnerDirectIssuanceView } from '@/lib/document-validity/issuance-owner-direct-request';
import type { UpkeepDecision } from '@/lib/document-validity/property-upkeep';
import { emailHref, phoneHref } from '@/lib/validation/text-link-segments';
import { CONVEYANCE_NS, LEGALITY_NS, REGISTRY_NS } from '@/components/document-registry/document-registry-labels';
import { useOwnerDirectIssuanceActions } from '@/components/document-registry/owner-direct-issuance-context';
import { OWNER_DIRECT_CONFIRM_KEYS, OWNER_DIRECT_KEYS } from '@/components/document-registry/owner-direct-labels';
import { OwnerDirectAssignForm } from '@/components/document-registry/OwnerDirectAssignForm';
import { IssuedAccessCode } from '@/components/document-registry/RegistryIssuanceAccessCode';
import { qualificationPhraseOf } from '@/components/document-registry/issuer-qualifications';
import { IssuanceCredentialLine, IssuanceHistoryLines, NO_REGISTRY_NAMES } from '@/components/document-registry/RegistryIssuanceHistory';
import { OWNER_BALL_KEYS, OWNER_STAGE_KEYS } from '@/components/owner-property/owner-issuance-labels';

const NAMESPACES = [REGISTRY_NS, CONVEYANCE_NS, LEGALITY_NS];

/** Ο διάλογος της ανάθεσης: κλειστός · η φόρμα · ο κωδικός §29 που μόλις εκδόθηκε (μία φορά). */
type AssignDialog =
  | { readonly kind: 'closed' }
  | { readonly kind: 'form' }
  | { readonly kind: 'code'; readonly code: string; readonly recipientName: string };

/** Η πράξη που περιμένει δεύτερο πάτημα. */
type Pending = 'approve' | 'reject' | 'cancel' | null;

/**
 * ADR-751 — ο `href` βγαίνει από τον ΕΝΑ κατασκευαστή (`emailHref` · `phoneHref`), που καθαρίζει το τηλέφωνο· τιμή που
 * ο σαρωτής δεν αναγνωρίζει ολόκληρη ⇒ **κείμενο**, ποτέ σύνδεσμος που θα άνοιγε κάτι άλλο από ό,τι γράφει.
 */
function ContactLink({ value, href }: { readonly value: string; readonly href: string | null }): React.ReactElement {
  return href === null
    ? <span className="text-xs">{value}</span>
    : <a href={href} className="text-xs underline underline-offset-4">{value}</a>;
}

function StatusLines({ view }: { readonly view: OwnerDirectIssuanceView }): React.ReactElement {
  const { t } = useTranslation(NAMESPACES);
  const { professional } = view;
  return (
    <>
      <p className="m-0 flex flex-wrap gap-x-2 text-sm text-foreground">
        {/* ⚠️ Πίνακας μέσα στο `t(…)`: ο γεννήτορας του route slice λύνει στατικά μόνο αυτή τη μορφή. */}
        <strong>{t(OWNER_STAGE_KEYS[view.stage])}</strong>
        {view.ballInCourt === null ? null : <span className="text-muted-foreground">{t(OWNER_BALL_KEYS[view.ballInCourt])}</span>}
      </p>
      <p className="m-0 flex flex-wrap items-baseline gap-x-2 text-sm text-foreground">
        <span className="text-muted-foreground">{t(OWNER_DIRECT_KEYS.professional)}</span>
        {professional === null ? (
          <span className="text-muted-foreground">{t(OWNER_DIRECT_KEYS.professionalUnreadable)}</span>
        ) : (
          <>
            <span>{professional.name}</span>
            <ContactLink value={professional.email} href={emailHref(professional.email)} />
            {professional.phone === null ? null : <ContactLink value={professional.phone} href={phoneHref(professional.phone)} />}
          </>
        )}
      </p>
      <IssuanceCredentialLine host="owner" record={view.record} space={null} />
      <IssuanceHistoryLines record={view.record} registry={NO_REGISTRY_NAMES} />
    </>
  );
}

interface ActionsProps {
  readonly view: OwnerDirectIssuanceView | null;
  readonly mayAssign: boolean;
  readonly onAssign: () => void;
  readonly onPending: (pending: Pending) => void;
}

/** Οι πράξεις του σταδίου — καμία για πράξη που ο μειωτής θα αρνιόταν (`ALLOWED_FROM`). */
function StageActions({ view, mayAssign, onAssign, onPending }: ActionsProps): React.ReactElement {
  const { t } = useTranslation(NAMESPACES);
  return (
    <footer className="flex flex-wrap gap-2">
      {mayAssign ? (
        <Button type="button" size="sm" variant="outline" className="w-fit" onClick={onAssign}>
          {t(view === null ? OWNER_DIRECT_KEYS.assign : OWNER_DIRECT_KEYS.reassign)}
        </Button>
      ) : null}
      {view?.stage === 'quoted' ? (
        <>
          <Button type="button" size="sm" variant="outline" onClick={() => onPending('approve')}>{t(OWNER_DIRECT_KEYS.approveQuote)}</Button>
          <Button type="button" size="sm" variant="outline" onClick={() => onPending('reject')}>{t(OWNER_DIRECT_KEYS.rejectQuote)}</Button>
        </>
      ) : null}
      {/* Κάθε ανοιχτό στάδιο δέχεται ακύρωση (`ALLOWED_FROM.cancel`). */}
      {view === null ? null : (
        <Button type="button" size="sm" variant="ghost" onClick={() => onPending('cancel')}>{t(OWNER_DIRECT_KEYS.cancelAssignment)}</Button>
      )}
    </footer>
  );
}

function confirmTextsOf(pending: Exclude<Pending, null>) {
  switch (pending) {
    case 'approve': return { title: OWNER_DIRECT_CONFIRM_KEYS.approveTitle, description: OWNER_DIRECT_CONFIRM_KEYS.approveDescription, confirm: OWNER_DIRECT_KEYS.approveQuote };
    case 'reject': return { title: OWNER_DIRECT_CONFIRM_KEYS.rejectTitle, description: OWNER_DIRECT_CONFIRM_KEYS.rejectDescription, confirm: OWNER_DIRECT_KEYS.rejectQuote };
    case 'cancel': return { title: OWNER_DIRECT_CONFIRM_KEYS.cancelTitle, description: OWNER_DIRECT_CONFIRM_KEYS.cancelDescription, confirm: OWNER_DIRECT_KEYS.cancelAssignment };
  }
}

function PendingConfirm({ pending, onClose, onConfirm }: { readonly pending: Pending; readonly onClose: () => void; readonly onConfirm: () => void }): React.ReactElement | null {
  const { t } = useTranslation(NAMESPACES);
  if (pending === null) return null;
  const texts = confirmTextsOf(pending);
  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title={t(texts.title)}
      description={t(texts.description)}
      confirmText={t(texts.confirm)}
      cancelText={t(OWNER_DIRECT_CONFIRM_KEYS.keep)}
      variant={pending === 'approve' ? 'default' : 'destructive'}
      onConfirm={onConfirm}
    />
  );
}

interface AssignDialogProps {
  readonly state: AssignDialog;
  readonly onState: (state: AssignDialog) => void;
  readonly propertyId: string;
  readonly documentKind: DocumentKind;
  readonly expectedStage: OwnerDirectIssuanceView['stage'] | null;
}

function OwnerDirectAssignDialog({ state, onState, propertyId, documentKind, expectedStage }: AssignDialogProps): React.ReactElement {
  const { t } = useTranslation(NAMESPACES);
  const close = () => onState({ kind: 'closed' });
  return (
    <Dialog open={state.kind !== 'closed'} onOpenChange={(open) => { if (!open) close(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t(OWNER_DIRECT_KEYS.dialogTitle)}</DialogTitle>
          {state.kind === 'form' ? <DialogDescription>{t(OWNER_DIRECT_KEYS.dialogDescription)}</DialogDescription> : null}
        </DialogHeader>
        {state.kind === 'form' ? (
          <OwnerDirectAssignForm
            propertyId={propertyId} documentKind={documentKind} expectedStage={expectedStage} close={close}
            onIssued={(issued) => onState({ kind: 'code', ...issued })}
          />
        ) : null}
        {state.kind === 'code' ? <IssuedAccessCode code={state.code} recipientName={state.recipientName} onDone={close} /> : null}
      </DialogContent>
    </Dialog>
  );
}

export interface OwnerDirectIssuanceCardProps {
  readonly propertyId: string;
  readonly documentKind: DocumentKind;
  /** Η απόφαση της υποχρέωσης — ανάθεση **μόνο** όταν επιβεβαιώθηκε ότι χρειάζεται (§35 Μ3, ίδιος κανόνας με το γραφείο). */
  readonly decision: UpkeepDecision | null;
}

export function OwnerDirectIssuanceCard({ propertyId, documentKind, decision }: OwnerDirectIssuanceCardProps): React.ReactElement | null {
  const { t } = useTranslation(NAMESPACES);
  const actions = useOwnerDirectIssuanceActions();
  const [dialog, setDialog] = useState<AssignDialog>({ kind: 'closed' });
  const [pending, setPending] = useState<Pending>(null);
  if (actions === null) return null;
  if (actions.reading.kind === 'unknown') return <p role="status" className="m-0 text-sm text-muted-foreground">{t(OWNER_DIRECT_KEYS.unknown)}</p>;
  const view = actions.reading.items.find((item) => item.documentKind === documentKind) ?? null;
  const busy = actions.busy.has(documentKind);
  const canAct = actions.canAct && !busy;
  // Νέα ανάθεση: καμία ανοιχτή + η υποχρέωση επιβεβαιώθηκε· ή ο επαγγελματίας αρνήθηκε (`canProposeIssuance`).
  const mayAssign = canAct && (view === null ? decision === 'required' : view.stage === 'declined');
  if (view === null && !mayAssign && dialog.kind === 'closed') return null;
  const confirm = () => {
    const current = pending;
    setPending(null);
    if (view === null || current === null) return;
    const target = { propertyId, documentKind };
    if (current === 'cancel') void actions.act({ action: 'cancel', ...target, expectedStage: view.stage });
    else if (view.record.quote !== null) {
      void actions.act({ action: 'decide', ...target, outcome: current === 'approve' ? 'approved' : 'rejected', quoteRevision: view.record.quote.revision, note: null });
    }
  };
  return (
    <section aria-label={t(OWNER_DIRECT_KEYS.heading)} className="flex flex-col gap-1.5 rounded-md border border-border p-3">
      {view === null ? null : <StatusLines view={view} />}
      {view === null && mayAssign ? (
        <p className="m-0 text-xs text-muted-foreground">{t(OWNER_DIRECT_KEYS.assignHint, { qualification: qualificationPhraseOf(t, documentKind) ?? '' })}</p>
      ) : null}
      {busy ? <span role="status" className="text-xs text-muted-foreground">{t(OWNER_DIRECT_KEYS.saving)}</span> : null}
      {canAct ? <StageActions view={view} mayAssign={mayAssign} onAssign={() => setDialog({ kind: 'form' })} onPending={setPending} /> : null}
      <PendingConfirm pending={pending} onClose={() => setPending(null)} onConfirm={confirm} />
      <OwnerDirectAssignDialog state={dialog} onState={setDialog} propertyId={propertyId} documentKind={documentKind} expectedStage={view?.stage ?? null} />
    </section>
  );
}
