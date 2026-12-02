'use client';

/**
 * @fileoverview ADR-945 §8.4 Φ3α — **η φόρμα «Ανάθεση στον δικό μου επαγγελματία»**: ο ιδιώτης γράφει όνομα + email
 *   (+ τηλέφωνο) ενός επαγγελματία **εκτός** Nestor και το προσόν που επιτρέπει ο νόμος· ο επαγγελματίας παίρνει σύνδεσμο
 *   (§28) για να δώσει προσφορά (§42) — χωρίς λογαριασμό.
 * @related IssuanceCredentialFields.tsx (το προσόν — ΙΔΙΟ με τη φόρμα του γραφείου) · RegistryIssuanceAccessCode.tsx
 *   (κωδικός §29 + υπενθυμίσεις §31 + η μία εμφάνιση του κωδικού — ΙΔΙΑ με την αποστολή του γραφείου) ·
 *   OwnerDirectIssuanceCard.tsx (ο καλών) · lib/document-validity/issuance-owner-direct-request.ts (το σύρμα)
 * @module components/document-registry/OwnerDirectAssignForm
 *
 * 🏆 **Πέρα από Jobber / Housecall Pro**: ο σύνδεσμος ζητά και 6ψήφιο κωδικό που λέει ο ιδιώτης τηλεφωνικά (προωθημένο
 *    email δεν αρκεί), και η επόμενη λήξη τον προτείνει πρώτο («οι επαγγελματίες μου», Φ3β).
 * 🔑 Τα όρια του πεδίου είναι **του σύρματος** (`OWNER_PROFESSIONAL_LIMITS`) — ένα σημείο για φόρμα και διακομιστή.
 * 🔑 Ο κωδικός **δεν** ξαναεμφανίζεται ποτέ: τον δείχνει η κάρτα (`onIssued`), στον ίδιο διάλογο, μέχρι το «Έγινε».
 */

import React, { useId, useState } from 'react';

import { DialogActionFooter } from '@/components/ui/dialog-action-footer';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { IssuerQualification } from '@/config/document-validity/document-issuers';
import type { DocumentKind } from '@/config/document-validity/document-validity';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { ISSUANCE_NOTE_MAX } from '@/lib/document-validity/issuance-assignment';
import { OWNER_PROFESSIONAL_LIMITS } from '@/lib/document-validity/issuance-owner-direct-request';
import type { IssuanceStage } from '@/lib/document-validity/issuance-stage';
import { REGISTRY_NS } from '@/components/document-registry/document-registry-labels';
import { IssuanceCredentialFields } from '@/components/document-registry/IssuanceCredentialFields';
import { onlyQualificationOf } from '@/components/document-registry/issuer-qualifications';
import { AccessCodeToggle, RemindersToggle } from '@/components/document-registry/RegistryIssuanceAccessCode';
import { useOwnerDirectIssuanceActions } from '@/components/document-registry/owner-direct-issuance-context';
import { OWNER_DIRECT_KEYS } from '@/components/document-registry/owner-direct-labels';

/** Ένα πεδίο κειμένου με ετικέτα (και, προαιρετικά, εξήγηση) — το ίδιο σχήμα για όνομα · email · τηλέφωνο. */
function TextField(props: {
  readonly label: string; readonly value: string; readonly onChange: (value: string) => void; readonly maxLength: number;
  readonly type?: 'text' | 'email' | 'tel'; readonly autoComplete?: string; readonly hint?: string;
}): React.ReactElement {
  const id = useId();
  const hintId = useId();
  return (
    <>
      <Label htmlFor={id} className="text-sm font-medium">{props.label}</Label>
      <Input
        id={id} type={props.type ?? 'text'} value={props.value} maxLength={props.maxLength} autoComplete={props.autoComplete}
        aria-describedby={props.hint === undefined ? undefined : hintId} onChange={(event) => props.onChange(event.target.value)}
      />
      {props.hint === undefined ? null : <p id={hintId} className="m-0 text-xs text-muted-foreground">{props.hint}</p>}
    </>
  );
}

/** Το πρόχειρο της φόρμας — ένα σημείο κατάστασης· το προσόν προεπιλέγεται όταν ο νόμος επιτρέπει μόνο ένα. */
function useAssignDraft(kind: DocumentKind) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [qualification, setQualification] = useState<IssuerQualification | null>(() => onlyQualificationOf(kind));
  const [registryNumber, setRegistryNumber] = useState('');
  const [requireAccessCode, setRequireAccessCode] = useState(true);
  const [sendReminders, setSendReminders] = useState(true);
  return {
    name, setName, email, setEmail, phone, setPhone, note, setNote, qualification, setQualification,
    registryNumber, setRegistryNumber, requireAccessCode, setRequireAccessCode, sendReminders, setSendReminders,
  };
}

export interface OwnerDirectAssignFormProps {
  readonly propertyId: string;
  readonly documentKind: DocumentKind;
  /** CAS — το στάδιο που βλέπει ο άνθρωπος (`null` = καμία ανοιχτή ανάθεση · `declined` = ανάθεση σε άλλον). */
  readonly expectedStage: IssuanceStage | null;
  readonly close: () => void;
  /**
   * §29 — ο κωδικός που μόλις εκδόθηκε. Τον κρατά ο **καλών** (η κάρτα): μετά την ανάθεση η κάρτα αλλάζει μορφή (κουμπί ⇒
   * κατάσταση), και ό,τι ζούσε μέσα στη φόρμα θα χανόταν πριν το δει ο άνθρωπος.
   */
  readonly onIssued: (issued: { readonly code: string; readonly recipientName: string }) => void;
}

export function OwnerDirectAssignForm({ propertyId, documentKind, expectedStage, close, onIssued }: OwnerDirectAssignFormProps): React.ReactElement {
  const { t } = useTranslation([REGISTRY_NS]);
  const actions = useOwnerDirectIssuanceActions();
  const draft = useAssignDraft(documentKind);
  const [sending, setSending] = useState(false);
  const ready = draft.name.trim() !== '' && draft.email.trim() !== '' && draft.qualification !== null;
  const submit = async () => {
    if (actions === null || draft.qualification === null) return;
    setSending(true);
    const outcome = await actions.act({
      action: 'assign', propertyId, documentKind, expectedStage,
      professional: { name: draft.name.trim(), email: draft.email.trim(), phone: draft.phone.trim() || null },
      qualification: draft.qualification, registryNumber: draft.registryNumber.trim() || null, note: draft.note.trim() || null,
      requireAccessCode: draft.requireAccessCode, sendReminders: draft.sendReminders,
    });
    setSending(false);
    if (outcome.ok && outcome.accessCode !== null) onIssued({ code: outcome.accessCode, recipientName: draft.name.trim() });
    else if (outcome.ok) close();
  };
  return (
    <form className="flex flex-col gap-2" onSubmit={(event) => { event.preventDefault(); void submit(); }} noValidate>
      <TextField label={t(OWNER_DIRECT_KEYS.nameLabel)} value={draft.name} onChange={draft.setName} maxLength={OWNER_PROFESSIONAL_LIMITS.nameMax} autoComplete="off" />
      <TextField
        label={t(OWNER_DIRECT_KEYS.emailLabel)} value={draft.email} onChange={draft.setEmail} maxLength={OWNER_PROFESSIONAL_LIMITS.emailMax}
        type="email" autoComplete="off" hint={t(OWNER_DIRECT_KEYS.emailHint)}
      />
      <TextField label={t(OWNER_DIRECT_KEYS.phoneLabel)} value={draft.phone} onChange={draft.setPhone} maxLength={OWNER_PROFESSIONAL_LIMITS.phoneMax} type="tel" autoComplete="off" />
      <IssuanceCredentialFields
        host="owner" kind={documentKind} qualification={draft.qualification} onQualification={draft.setQualification}
        registryNumber={draft.registryNumber} onRegistryNumber={draft.setRegistryNumber}
      />
      <NoteField value={draft.note} onChange={draft.setNote} />
      <AccessCodeToggle checked={draft.requireAccessCode} onChange={draft.setRequireAccessCode} />
      <RemindersToggle checked={draft.sendReminders} onChange={draft.setSendReminders} />
      <DialogActionFooter
        cancelLabel={t(OWNER_DIRECT_KEYS.cancel)} confirmLabel={t(OWNER_DIRECT_KEYS.submit)} busyLabel={t(OWNER_DIRECT_KEYS.sending)}
        onCancel={close} onConfirm={() => { void submit(); }} isSubmitting={sending} canSubmit={ready && actions !== null}
      />
    </form>
  );
}

function NoteField({ value, onChange }: { readonly value: string; readonly onChange: (value: string) => void }): React.ReactElement {
  const { t } = useTranslation([REGISTRY_NS]);
  const id = useId();
  return (
    <>
      <Label htmlFor={id} className="text-sm font-medium">{t(OWNER_DIRECT_KEYS.noteLabel)}</Label>
      <Textarea id={id} value={value} maxLength={ISSUANCE_NOTE_MAX} onChange={(event) => onChange(event.target.value)} />
    </>
  );
}
