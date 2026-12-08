'use client';

/**
 * @fileoverview Διάλογος νέου / επεξεργασίας τραπεζικού λογαριασμού της εταιρείας (ADR-963 §4.8 · ADR-ACC-018 §15)
 * @description ΜΙΑ φόρμα με τις Επαφές: τα κοινά πεδία ταυτότητας (`BankAccountIdentityFields` — ο λογαριασμός ζει
 *   στην επαφή του χώρου) + το τμήμα «Τιμολόγηση» (στα τιμολόγια · προεπιλογή · εσωτερική ετικέτα), που ανήκει στο
 *   Λογιστικό. Το IBAN κλειδώνει στην επεξεργασία: άλλο IBAN = άλλος λογαριασμός. Άρνηση ⇒ ο ΕΝΑΣ πίνακας μετάφρασης.
 * @compliance CLAUDE.md Enterprise Standards — zero `any`, no inline styles, semantic HTML, i18n
 */

import { useEffect, useId, useState, type FormEvent } from 'react';
import { useTranslation } from '@/i18n/hooks/useTranslation';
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

/** Κατάσταση + υποβολή: επαναφορά σε κάθε άνοιγμα, έλεγχος όλων των πεδίων, άρνηση διακομιστή ως κλειδί i18n. */
function useBankAccountForm({ open, onOpenChange, editing, defaultHolderName, onSubmit }: BankAccountDialogProps) {
  const [form, setForm] = useState<BankAccountFormState>(() => emptyBankAccountForm(defaultHolderName));
  const [errors, setErrors] = useState<BankAccountIdentityErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(editing ? bankAccountFormOf(editing, defaultHolderName) : emptyBankAccountForm(defaultHolderName));
    setErrors({});
    setSubmitError(null);
  }, [open, editing, defaultHolderName]);

  const patchIdentity = (changes: Partial<BankAccountFormState['identity']>) =>
    setForm((current) => ({ ...current, identity: { ...current.identity, ...changes } }));
  const patchRole = (changes: Partial<InvoiceRoleFormState>) =>
    setForm((current) => ({ ...current, role: { ...current.role, ...changes } }));

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found = bankAccountFormErrors(form, editing === null);
    setErrors(found);
    setSubmitError(null);
    if (hasIdentityErrors(found)) return;
    setSaving(true);
    try {
      await onSubmit(form, editing);
      onOpenChange(false);
    } catch (cause) {
      setSubmitError(bankAccountRefusalKey(cause));
    } finally {
      setSaving(false);
    }
  };

  return { form, patchIdentity, patchRole, errors, submitError, saving, handleSubmit };
}

export function BankAccountDialog(props: BankAccountDialogProps) {
  const { open, onOpenChange, editing } = props;
  const { t } = useTranslation(['accounting', 'banking']);
  const { form, patchIdentity, patchRole, errors, submitError, saving, handleSubmit } = useBankAccountForm(props);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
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
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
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
