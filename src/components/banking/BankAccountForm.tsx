'use client';

/**
 * @fileoverview Φόρμα τραπεζικού λογαριασμού **επαφής** (ADR-963 §4.8)
 * @description = τα κοινά πεδία ταυτότητας (`BankAccountIdentityFields`, ίδια με το Λογιστικό) + το πλαίσιο της επαφής:
 *   «Κύριος λογαριασμός» (έννοια **της επαφής** — όχι η «Προεπιλογή τιμολογίων» της εταιρείας) και «Ενεργός».
 *   Το IBAN κλειδώνει στην επεξεργασία (άλλο IBAN = άλλος λογαριασμός). Άρνηση του server ⇒ μεταφρασμένο μήνυμα από
 *   τον ΕΝΑ πίνακα (`bank-account-refusals`), ποτέ το κείμενο του server. Κανένα IBAN σε log.
 * @compliance CLAUDE.md Enterprise Standards — zero `any`, no inline styles, semantic HTML, i18n · ADR-001 (Radix Select)
 */

import React, { useId, useState } from 'react';
import { Save, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Spinner } from '@/components/ui/spinner';
import { InfoLabel } from '@/components/ui/InfoLabel';
import { cn } from '@/lib/utils';
import { useIconSizes } from '@/hooks/useIconSizes';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { ACCOUNT_TYPE_OPTIONS, type BankAccount, type BankAccountInput } from '@/types/contacts/banking';
import { BankAccountIdentityFields } from './BankAccountIdentityFields';
import {
  bankAccountIdentityErrors, bankAccountIdentityOf, cleanedBankAccountIdentity, emptyBankAccountIdentity,
  hasIdentityErrors, type BankAccountIdentityErrors, type BankAccountIdentityState,
} from './bank-account-identity-state';
import { bankAccountRefusalKey } from './bank-account-refusals';
import type { BankAccountFormProps } from './bank-account-form-types';

/** Το πλαίσιο της επαφής πάνω στην κοινή ταυτότητα. */
interface ContactAccountFlags {
  isPrimary: boolean;
  isActive: boolean;
}

function initialIdentity(account: BankAccount | undefined, contactName: string | undefined): BankAccountIdentityState {
  return account ? bankAccountIdentityOf(account, contactName ?? '') : emptyBankAccountIdentity(contactName ?? '');
}

/** Η ταυτότητα + οι σημαίες ως `BankAccountInput` (κενό ⇒ `undefined`, όπως το σχήμα της επαφής). */
export function bankAccountInputOf(identity: BankAccountIdentityState, flags: ContactAccountFlags): BankAccountInput {
  const clean = cleanedBankAccountIdentity(identity);
  return {
    iban: clean.iban, bankName: clean.bankName, bankCode: clean.bankCode ?? undefined,
    holderName: clean.holderName ?? undefined, accountType: clean.accountType, currency: clean.currency,
    accountNumber: clean.accountNumber ?? undefined, branch: clean.branch ?? undefined, notes: clean.notes ?? undefined,
    isPrimary: flags.isPrimary && flags.isActive, isActive: flags.isActive,
  };
}

/** Κατάσταση + υποβολή: έλεγχος όλων των πεδίων, μετά αποστολή· άρνηση ⇒ κλειδί i18n. */
function useContactBankAccountForm({ account, contactName, onSubmit }: BankAccountFormProps) {
  const [identity, setIdentity] = useState(() => initialIdentity(account, contactName));
  const [flags, setFlags] = useState<ContactAccountFlags>(() => ({
    isPrimary: account?.isPrimary ?? false, isActive: account?.isActive ?? true,
  }));
  const [errors, setErrors] = useState<BankAccountIdentityErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const patchIdentity = (changes: Partial<BankAccountIdentityState>) => setIdentity((current) => ({ ...current, ...changes }));

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found = bankAccountIdentityErrors(identity, { isCreate: !account, holderRequired: false });
    setErrors(found);
    setSubmitError(null);
    if (hasIdentityErrors(found)) return;
    try {
      await onSubmit(bankAccountInputOf(identity, flags));
    } catch (cause) {
      setSubmitError(bankAccountRefusalKey(cause));
    }
  };

  return { identity, patchIdentity, flags, setFlags, errors, submitError, handleSubmit };
}

export function BankAccountForm(props: BankAccountFormProps) {
  const { account, onCancel, loading = false, className, formId, hideActions = false } = props;
  const { t } = useTranslation('banking');
  const { identity, patchIdentity, flags, setFlags, errors, submitError, handleSubmit } = useContactBankAccountForm(props);

  return (
    <form id={formId} onSubmit={handleSubmit} className={cn('space-y-6', className)} noValidate>
      <BankAccountIdentityFields
        value={identity} onChange={patchIdentity} errors={errors} ibanLocked={account !== undefined}
        disabled={loading} accountTypes={ACCOUNT_TYPE_OPTIONS} showBankDetails holderRequired={false}
      />
      <ContactAccountFlagFields flags={flags} disabled={loading} onChange={(changes) => setFlags((f) => ({ ...f, ...changes }))} />
      {submitError && (
        <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{t(submitError)}</p>
      )}
      {!hideActions && <BankAccountFormActions isEditing={account !== undefined} loading={loading} onCancel={onCancel} />}
    </form>
  );
}

interface FlagFieldsProps {
  flags: ContactAccountFlags;
  disabled: boolean;
  onChange: (changes: Partial<ContactAccountFlags>) => void;
}

/** «Κύριος» (με επεξήγηση: ΔΕΝ είναι η προεπιλογή τιμολογίων) και «Ενεργός». Ανενεργός ≠ κύριος. */
function ContactAccountFlagFields({ flags, disabled, onChange }: FlagFieldsProps) {
  const { t } = useTranslation('banking');
  const ids = useId();
  return (
    <fieldset className="space-y-4">
      <legend className="sr-only">{t('form.statusLegend')}</legend>
      <p className="flex items-center justify-between gap-3">
        <InfoLabel htmlFor={`${ids}-primary`} label={t('account.primaryAccount')} tooltip={t('help.primary')} />
        <Switch id={`${ids}-primary`} variant="status" checked={flags.isPrimary && flags.isActive}
          disabled={disabled || !flags.isActive} onCheckedChange={(isPrimary) => onChange({ isPrimary })} />
      </p>
      <p className="flex items-center justify-between gap-3">
        <InfoLabel htmlFor={`${ids}-active`} label={t('account.activeAccount')} tooltip={t('help.active')} />
        <Switch id={`${ids}-active`} variant="status" checked={flags.isActive} disabled={disabled}
          onCheckedChange={(isActive) => onChange({ isActive })} />
      </p>
    </fieldset>
  );
}

function BankAccountFormActions({ isEditing, loading, onCancel }: { isEditing: boolean; loading: boolean; onCancel: () => void }) {
  const { t } = useTranslation('banking');
  const iconSizes = useIconSizes();
  return (
    <footer className="flex justify-end gap-3 border-t pt-4">
      <Button type="button" variant="outline" onClick={onCancel} disabled={loading}>
        <X size={iconSizes.numeric.sm} className="mr-2" />
        {t('form.cancel')}
      </Button>
      <Button type="submit" disabled={loading}>
        {loading ? <Spinner size="small" color="inherit" className="mr-2" /> : <Save size={iconSizes.numeric.sm} className="mr-2" />}
        {isEditing ? t('form.submit') : t('form.add')}
      </Button>
    </footer>
  );
}
