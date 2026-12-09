'use client';

/**
 * @fileoverview Διάλογος νέου / επεξεργασίας τραπεζικού λογαριασμού της εταιρείας (ADR-963 §4.8 · ADR-ACC-018 §15)
 * @description ΜΙΑ φόρμα με τις Επαφές: τα κοινά πεδία ταυτότητας (`BankAccountIdentityFields` — ο λογαριασμός ζει
 *   στην επαφή του χώρου) + το τμήμα «Τιμολόγηση» (στα τιμολόγια · προεπιλογή · εσωτερική ετικέτα), που ανήκει στο
 *   Λογιστικό. Το IBAN κλειδώνει στην επεξεργασία: άλλο IBAN = άλλος λογαριασμός. Άρνηση ⇒ ο ΕΝΑΣ πίνακας μετάφρασης.
 *   Κλείσιμο (ADR-912 §12.12): το κλικ έξω ΔΕΝ κλείνει· Esc · ✕ · «Ακύρωση» ρωτούν την ΚΟΙΝΗ ερώτηση εξόδου μόνο όταν η
 *   φόρμα διαφέρει από την αφετηρία της (Αποθήκευση · Απόρριψη · Συνέχεια επεξεργασίας).
 * @compliance CLAUDE.md Enterprise Standards — zero `any`, no inline styles, semantic HTML, i18n
 */

import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { useUnsavedEdits, useUnsavedEditsSaver } from '@/hooks/useUnsavedEdits';
import { guardDiscard } from '@/lib/unsaved-edits/leave-guard';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Spinner } from '@/components/ui/spinner';
import { InfoLabel } from '@/components/ui/InfoLabel';
import { FormField } from '@/components/ui/form/FormComponents';
import { BankAccountIdentityFields } from '@/components/banking/BankAccountIdentityFields';
import { hasIdentityErrors, type BankAccountIdentityErrors } from '@/components/banking/bank-account-identity-state';
import { bankAccountRefusalKey } from '@/components/banking/bank-account-refusals';
import { BANK_ACCOUNT_TYPES, type BankAccountConfig } from '../../types';
import {
  bankAccountFormErrors, bankAccountFormOf, emptyBankAccountForm,
  type BankAccountFormState, type InvoiceRoleFormState,
} from './bank-account-form-state';

interface BankAccountDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** `null` ⇒ νέος λογαριασμός */
  editing: BankAccountConfig | null;
  /** Η επωνυμία της εταιρείας — προτεινόμενος δικαιούχος */
  defaultHolderName: string;
  onSubmit: (form: BankAccountFormState, editing: BankAccountConfig | null) => Promise<void>;
}

/** Η φόρμα όπως θα ήταν αν δεν την άγγιζε κανείς — η ΙΔΙΑ συνάρτηση που τη γεμίζει σε κάθε άνοιγμα. */
function pristineFormOf(editing: BankAccountConfig | null, defaultHolderName: string): BankAccountFormState {
  return editing ? bankAccountFormOf(editing, defaultHolderName) : emptyBankAccountForm(defaultHolderName);
}

type SubmissionInput = Pick<BankAccountDialogProps, 'onOpenChange' | 'editing' | 'onSubmit'> & {
  form: BankAccountFormState;
};

/** Υποβολή: έλεγχος όλων των πεδίων, άρνηση διακομιστή ως κλειδί i18n. Ένας δρόμος για το κουμπί ΚΑΙ για την ερώτηση εξόδου. */
function useBankAccountSubmission({ form, editing, onSubmit, onOpenChange }: SubmissionInput) {
  const [errors, setErrors] = useState<BankAccountIdentityErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const resetFeedback = useCallback(() => {
    setErrors({});
    setSubmitError(null);
  }, []);

  /** `true` ⇒ αποθηκεύτηκε και ο διάλογος κλείνει· `false` ⇒ μένει ανοιχτός με το σφάλμα του. */
  const submit = async (): Promise<boolean> => {
    const found = bankAccountFormErrors(form, editing === null);
    setErrors(found);
    setSubmitError(null);
    if (hasIdentityErrors(found)) return false;
    setSaving(true);
    try {
      await onSubmit(form, editing);
      onOpenChange(false);
      return true;
    } catch (cause) {
      setSubmitError(bankAccountRefusalKey(cause));
      return false;
    } finally {
      setSaving(false);
    }
  };

  return { errors, submitError, saving, submit, resetFeedback };
}

/** Κατάσταση της φόρμας: επαναφορά σε κάθε άνοιγμα, δήλωση αλλαγών, «Αποθήκευση» για την ερώτηση εξόδου. */
function useBankAccountForm({ open, onOpenChange, editing, defaultHolderName, onSubmit }: BankAccountDialogProps) {
  const pristine = useMemo(() => pristineFormOf(editing, defaultHolderName), [editing, defaultHolderName]);
  const [form, setForm] = useState<BankAccountFormState>(pristine);
  const { errors, submitError, saving, submit, resetFeedback } =
    useBankAccountSubmission({ form, editing, onSubmit, onOpenChange });

  useEffect(() => {
    if (!open) return;
    setForm(pristine);
    resetFeedback();
  }, [open, pristine, resetFeedback]);

  // Σύγκριση περιεχομένου (ADR-912 §12.12): γράμμα που γράφτηκε και σβήστηκε ΔΕΝ είναι αλλαγή.
  const dirty = useUnsavedEdits(open, form, pristine);
  // Η «Αποθήκευση» της ερώτησης εξόδου τρέχει την ΙΔΙΑ υποβολή — με τον ίδιο έλεγχο πεδίων και την ίδια άρνηση.
  useUnsavedEditsSaver(dirty, submit);

  const patchIdentity = (changes: Partial<BankAccountFormState['identity']>) =>
    setForm((current) => ({ ...current, identity: { ...current.identity, ...changes } }));
  const patchRole = (changes: Partial<InvoiceRoleFormState>) =>
    setForm((current) => ({ ...current, role: { ...current.role, ...changes } }));

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submit();
  };

  return { form, dirty, patchIdentity, patchRole, errors, submitError, saving, handleSubmit };
}

export function BankAccountDialog(props: BankAccountDialogProps) {
  const { open, onOpenChange, editing } = props;
  const { t } = useTranslation(['accounting', 'banking']);
  const { form, dirty, patchIdentity, patchRole, errors, submitError, saving, handleSubmit } = useBankAccountForm(props);

  // Esc · ✕ · «Ακύρωση»: ΜΙΑ πόρτα εξόδου — ρωτά πριν χαθεί ό,τι γράφτηκε. Το κλικ έξω δεν κλείνει ποτέ.
  const requestOpenChange = (next: boolean) => {
    if (next) onOpenChange(true);
    else guardDiscard(dirty, () => onOpenChange(false));
  };

  return (
    <Dialog open={open} onOpenChange={requestOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto" dismissOnOutsideInteraction={false}>
        <DialogHeader>
          <DialogTitle>{t(editing ? 'setup.bankAccounts.editTitle' : 'setup.bankAccounts.createTitle')}</DialogTitle>
          <DialogDescription>{t('setup.bankAccounts.dialogDescription')}</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-6" noValidate>
          <BankAccountIdentityFields
            value={form.identity} onChange={patchIdentity} errors={errors} ibanLocked={editing !== null}
            disabled={saving} accountTypes={BANK_ACCOUNT_TYPES} showBankDetails={false} holderRequired
          />
          <InvoiceRoleFields role={form.role} disabled={saving} onChange={patchRole} />
          {submitError && <p role="alert" className="text-sm text-destructive">{t(`banking:${submitError}`)}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => requestOpenChange(false)} disabled={saving}>
              {t('setup.bankAccounts.cancel')}
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Spinner size="small" className="mr-2" />}
              {t(editing ? 'setup.bankAccounts.save' : 'setup.bankAccounts.create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface InvoiceRoleFieldsProps {
  role: InvoiceRoleFormState;
  disabled: boolean;
  onChange: (changes: Partial<InvoiceRoleFormState>) => void;
}

/** «Τιμολόγηση» — ο ρόλος του λογαριασμού στο Λογιστικό (με επεξήγηση: η Προεπιλογή ΔΕΝ είναι ο «Κύριος» της επαφής). */
function InvoiceRoleFields({ role, disabled, onChange }: InvoiceRoleFieldsProps) {
  const { t } = useTranslation('banking');
  const ids = useId();
  return (
    <fieldset className="space-y-4 rounded-md border p-4" disabled={disabled}>
      <legend className="px-1 text-sm font-medium">{t('invoicing.title')}</legend>
      <p className="flex items-center justify-between gap-3">
        <InfoLabel htmlFor={`${ids}-show`} label={t('invoicing.showOnInvoices')} tooltip={t('help.showOnInvoices')} />
        <Switch id={`${ids}-show`} checked={role.showOnInvoices}
          onCheckedChange={(showOnInvoices) => onChange({ showOnInvoices })} />
      </p>
      <p className="flex items-center justify-between gap-3">
        <InfoLabel htmlFor={`${ids}-default`} label={t('invoicing.isDefaultForInvoices')} tooltip={t('help.defaultForInvoices')} />
        <Switch id={`${ids}-default`} checked={role.showOnInvoices && role.isDefaultForInvoices} disabled={!role.showOnInvoices}
          onCheckedChange={(isDefaultForInvoices) => onChange({ isDefaultForInvoices })} />
      </p>
      <FormField label={t('invoicing.label')} helpText={t('invoicing.labelHint')}>
        {(id) => (
          <Input id={id} value={role.label} maxLength={80} placeholder={t('invoicing.labelPlaceholder')}
            onChange={(e) => onChange({ label: e.target.value })} />
        )}
      </FormField>
    </fieldset>
  );
}
