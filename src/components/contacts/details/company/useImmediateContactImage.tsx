'use client';

/**
 * @fileoverview **Λογότυπο / φωτογραφία εκπροσώπου από την ΠΡΟΒΟΛΗ** μιας επαφής-εταιρείας (ADR-956 Φ1).
 * @module components/contacts/details/company/useImmediateContactImage
 *
 * Ροή: κλικ/ρίψη σε **άδεια** κλειστή θέση ⇒ η ΙΔΙΑ `EnterprisePhotoUpload` ανοίγει με `photoFile` ⇒ το **υπάρχον**
 * αυτόματο ανέβασμα (`FileRecord`, ADR-031/292 — κανένας δεύτερος δρόμος) ⇒ προεπισκόπηση + «Αποθήκευση» / «Ακύρωση».
 *
 * 🔑 **Ένας δρόμος εγγραφής**: η «Αποθήκευση» γράφει **ΕΝΑ** πεδίο (`logoURL` ή `photoURL`) από τον δρόμο καταχώρισης
 *    της προβολής (`RegisterFormData`, τρόπος `'image'` — ίδιος φραγμός, ίδιοι φρουροί, ίδιο Ιστορικό).
 * 🔑 **Αναίρεση**: toast με «Αναίρεση» που ξαναγράφει την **προηγούμενη** τιμή (`''` αν δεν υπήρχε) από τον ίδιο δρόμο.
 *    Το παλιό αρχείο **μένει** ως `FileRecord` (ο τρόπος `'image'` δεν καθαρίζει αρχεία) — γι' αυτό η αναίρεση δουλεύει.
 *    Αποσύρεται μόλις η τιμή πάψει να είναι αυτή που γράφτηκε, και με το unmount.
 * 🔑 **Αποτυχία** ⇒ κανένα toast αναίρεσης, η παλιά τιμή μένει, η επιλογή μένει (ξανά «Αποθήκευση» ή «Ακύρωση»).
 * 🔑 **Ακύρωση** ⇒ τίποτα δεν γράφεται· νέο κλειδί θέσης ⇒ καμία ξεχασμένη προεπισκόπηση.
 * 🔑 Χωρίς `register` (επεξεργασία · δημιουργία · κάδος · μόνο ανάγνωση) ⇒ `undefined`: η θέση μένει ακριβώς ως πριν.
 */

import { useCallback, useMemo, useRef, useState } from 'react';

import { ImmediateImageConfirm } from '@/components/contacts/details/company/ImmediateImageConfirm';
import {
  ContactImageNotWrittenError,
  type RegisterFormData,
  type RegisterFormDataOptions,
} from '@/components/contacts/details/contact-details/useEvidenceRegister';
import type { PhotoSlotViewBinding } from '@/components/ui/UnifiedPhotoManager';
import { useUndoToasts } from '@/hooks/notifications/useUndoToasts';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { COMMON_NAMESPACES } from '@/i18n/namespace-bundles';
import type { ContactFormData } from '@/types/ContactFormTypes';

export type ContactImageField = 'logoURL' | 'photoURL';

interface UseImmediateContactImageParams {
  readonly formData: ContactFormData;
  readonly field: ContactImageField;
  readonly register: RegisterFormData | undefined;
}

/** Η επιλογή που περιμένει «Αποθήκευση»: το αρχείο και, όταν ανέβει, το URL του. */
interface PendingImage {
  readonly file: File;
  readonly url: string | null;
}

const IMAGE_REGISTER: RegisterFormDataOptions = { kind: 'image' };
const NO_LIVE_KEYS: ReadonlySet<string> = new Set();
const SAVED_MESSAGE: Readonly<Record<ContactImageField, string>> = {
  logoURL: 'photoManager.viewImage.logoSaved',
  photoURL: 'photoManager.viewImage.photoSaved',
};

/** Η διαφορά **ενός** πεδίου — ό,τι γράφεται, τίποτα άλλο. */
function singleFieldChange(field: ContactImageField, value: string): Partial<ContactFormData> {
  return field === 'logoURL' ? { logoURL: value } : { photoURL: value };
}

/** Γράφει την τιμή και δείχνει την «Αναίρεση». Απορρίπτεται όταν δεν γράφτηκε. */
function useImageCommit({ formData, field, register }: UseImmediateContactImageParams) {
  const { t } = useTranslation(COMMON_NAMESPACES);
  const latest = useRef(formData);
  latest.current = formData;
  const current = formData[field] ?? '';
  const [undoable, setUndoable] = useState<string | null>(null);
  const liveKeys = useMemo(
    () => (undoable !== null && current === undoable ? new Set([field]) : NO_LIVE_KEYS),
    [current, field, undoable],
  );
  const showUndo = useUndoToasts(formData.id ?? '', liveKeys, { retireOnUnmount: true });

  const write = useCallback((value: string): Promise<void> => {
    const change = singleFieldChange(field, value);
    if (!register) return Promise.reject(new ContactImageNotWrittenError());
    return register({ ...latest.current, ...change }, change, IMAGE_REGISTER);
  }, [field, register]);

  return useCallback(async (url: string): Promise<void> => {
    const previous = latest.current[field] ?? '';
    await write(url);
    setUndoable(url);
    showUndo({
      key: field,
      message: t(SAVED_MESSAGE[field]),
      undoLabel: t('notifications.undo'),
      type: 'success',
      // Αποτυχία αναίρεσης: ο δρόμος καταχώρισης την είπε ήδη στον άνθρωπο.
      onUndo: () => { setUndoable(null); write(previous).catch(() => undefined); },
    });
  }, [field, showUndo, t, write]);
}

interface BindingState {
  readonly field: ContactImageField;
  readonly session: number;
  readonly pending: PendingImage | null;
  readonly saving: boolean;
  readonly current: string;
}

interface BindingActions {
  readonly pick: (file: File) => void;
  readonly uploaded: (file: File, url: string) => void;
  readonly save: () => void;
  readonly close: () => void;
}

/** Οι ιδιότητες της θέσης ανά κατάσταση — άδεια προβολή (επιλογή) ή ανοιχτή επιλογή (ανέβασμα + επιβεβαίωση). */
function buildBinding({ field, session, pending, saving, current }: BindingState, actions: BindingActions): PhotoSlotViewBinding {
  const key = `${field}-view-${session}`;
  if (!pending) return { key, uploadProps: { photoPreview: current || undefined, onPickWhileDisabled: actions.pick } };
  const { file } = pending;
  return {
    key,
    uploadProps: {
      photoFile: file,
      photoPreview: pending.url ?? undefined,
      disabled: saving,
      onFileChange: (next) => (next ? actions.pick(next) : actions.close()),
      onUploadComplete: (result) => { if (result.url) actions.uploaded(file, result.url); },
    },
    footer: <ImmediateImageConfirm canSave={pending.url !== null} saving={saving} onSave={actions.save} onCancel={actions.close} />,
  };
}

export function useImmediateContactImage(params: UseImmediateContactImageParams): PhotoSlotViewBinding | undefined {
  const { formData, field, register } = params;
  const [pending, setPending] = useState<PendingImage | null>(null);
  const [saving, setSaving] = useState(false);
  const [session, setSession] = useState(0);
  const commit = useImageCommit(params);

  const close = useCallback(() => { setPending(null); setSession((n) => n + 1); }, []);
  const pick = useCallback((file: File) => setPending({ file, url: null }), []);
  // Ολοκλήρωση ανεβάσματος παλιότερης (ακυρωμένης/αντικατεστημένης) επιλογής δεν αγγίζει την τρέχουσα.
  const uploaded = useCallback((file: File, url: string) => {
    setPending((state) => (state?.file === file ? { file, url } : state));
  }, []);
  const save = useCallback(() => {
    const url = pending?.url;
    if (!url || saving) return;
    setSaving(true);
    // Απόρριψη = δεν γράφτηκε: ο δρόμος καταχώρισης το είπε· η επιλογή μένει για νέα «Αποθήκευση» ή «Ακύρωση».
    commit(url).then(close, () => undefined).finally(() => setSaving(false));
  }, [close, commit, pending, saving]);

  if (!register) return undefined;
  const current = formData[field] ?? '';
  return buildBinding({ field, session, pending, saving, current }, { pick, uploaded, save, close });
}
