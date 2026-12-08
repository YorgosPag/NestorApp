'use client';

/**
 * @fileoverview Τα πεδία ταυτότητας ενός τραπεζικού λογαριασμού — ΕΝΑ συστατικό για Επαφές και Λογιστικό (ADR-963 §4.8)
 * @description IBAN · τράπεζα · BIC · δικαιούχος · τύπος · (νόμισμα · αριθμός · υποκατάστημα) · σημειώσεις. Ελεγχόμενο:
 *   η κατάσταση και οι κανόνες ζουν στο `bank-account-identity-state.ts`· κάθε οθόνη προσθέτει μόνο το δικό της πλαίσιο
 *   (Επαφές: «Κύριος» · Λογιστικό: «Τιμολόγηση»). Σφάλματα **δίπλα στο πεδίο** (`FormField`), όλα μαζί.
 * @compliance CLAUDE.md Enterprise Standards — zero `any`, no inline styles, semantic HTML, i18n
 */

import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { FormField } from '@/components/ui/form/FormComponents';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import {
  BANK_ACCOUNT_CURRENCIES, isAccountType, isCurrencyCode, type AccountType,
} from '@/types/contacts/banking';
import { IBANInput } from './IBANInput';
import { BankSelector, bankSelection } from './BankSelector';
import {
  withDetectedBank, withManualBank,
  type BankAccountIdentityErrors, type BankAccountIdentityState,
} from './bank-account-identity-state';

export interface BankAccountIdentityFieldsProps {
  value: BankAccountIdentityState;
  onChange: (changes: Partial<BankAccountIdentityState>) => void;
  errors: BankAccountIdentityErrors;
  /** Αποθηκευμένος λογαριασμός ⇒ το IBAN δεν αλλάζει (ADR-963 §4.1) */
  ibanLocked: boolean;
  disabled?: boolean;
  /** Οι τύποι που δέχεται η οθόνη (υποσύνολο του λεξιλογίου της επαφής) */
  accountTypes: readonly AccountType[];
  /** Νόμισμα + αριθμός λογαριασμού + υποκατάστημα (Επαφές) */
  showBankDetails: boolean;
  /** Ο δικαιούχος τυπώνεται ⇒ υποχρεωτικός */
  holderRequired: boolean;
}

type FieldsProps = Pick<BankAccountIdentityFieldsProps, 'value' | 'onChange' | 'errors' | 'disabled'>;

export function BankAccountIdentityFields(props: BankAccountIdentityFieldsProps) {
  const { t } = useTranslation('banking');
  return (
    <fieldset className="space-y-4" disabled={props.disabled}>
      <legend className="sr-only">{t('form.identityLegend')}</legend>
      <IbanField {...props} />
      <BankFields {...props} />
      <HolderField {...props} />
      <TypeAndCurrencyFields {...props} />
      {props.showBankDetails && <BankDetailsFields {...props} />}
      <FormField label={t('form.notes')}>
        {(id) => (
          <Textarea id={id} rows={2} value={props.value.notes} placeholder={t('form.notesPlaceholder')}
            onChange={(e) => props.onChange({ notes: e.target.value })} />
        )}
      </FormField>
    </fieldset>
  );
}

function IbanField({ value, onChange, errors, disabled, ibanLocked }: FieldsProps & { ibanLocked: boolean }) {
  const { t } = useTranslation('banking');
  return (
    <section className="space-y-1">
      <IBANInput
        value={value.iban}
        onChange={(iban) => onChange(withDetectedBank(value, iban))}
        disabled={disabled || ibanLocked}
        error={errors.iban ? t(`form.validation.${errors.iban}`) : undefined}
        showBankName
        required
      />
      {ibanLocked && <p className="text-xs text-muted-foreground">{t('form.ibanLocked')}</p>}
    </section>
  );
}

/** Τράπεζα από τον κατάλογο (με BIC) ή ελεύθερα — όνομα + BIC μένουν πάντα ορατά και διορθώσιμα. */
function BankFields({ value, onChange, errors }: FieldsProps) {
  const { t } = useTranslation('banking');
  return (
    <>
      <BankSelector
        value={value.bankCode}
        onChange={(code, bank) => onChange(bank ? withManualBank(bankSelection(code, bank)) : {})}
        grouped
        allowOther
      />
      {value.bankSource === 'derived' && value.bankName && (
        <p className="text-xs text-muted-foreground">{t('form.bankAutoDetected')}</p>
      )}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField label={t('form.bankName')} required errorText={errors.bankName && t(`form.validation.${errors.bankName}`)}>
          {(id) => (
            <Input id={id} value={value.bankName} placeholder={t('form.bankNamePlaceholder')}
              onChange={(e) => onChange(withManualBank({ bankName: e.target.value }))} />
          )}
        </FormField>
        <FormField label={t('form.bic')} errorText={errors.bankCode && t(`form.validation.${errors.bankCode}`)}>
          {(id) => (
            <Input id={id} className="font-mono" value={value.bankCode}
              onChange={(e) => onChange(withManualBank({ bankCode: e.target.value.toUpperCase() }))} />
          )}
        </FormField>
      </section>
    </>
  );
}

function HolderField({ value, onChange, errors, holderRequired }: FieldsProps & { holderRequired: boolean }) {
  const { t } = useTranslation('banking');
  return (
    <FormField
      label={t('form.holderName')}
      required={holderRequired}
      helpText={t('form.holderBankHint')}
      errorText={errors.holderName && t(`form.validation.${errors.holderName}`)}
    >
      {(id) => (
        <Input id={id} value={value.holderName} maxLength={70} placeholder={t('form.holderPlaceholder')}
          onChange={(e) => onChange({ holderName: e.target.value })} />
      )}
    </FormField>
  );
}

function TypeAndCurrencyFields({ value, onChange, accountTypes, showBankDetails }: FieldsProps & {
  accountTypes: readonly AccountType[]; showBankDetails: boolean;
}) {
  const { t } = useTranslation('banking');
  return (
    <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <FormField label={t('account.type')}>
        {(id) => (
          <Select value={value.accountType} onValueChange={(type) => { if (isAccountType(type)) onChange({ accountType: type }); }}>
            <SelectTrigger id={id}><SelectValue /></SelectTrigger>
            <SelectContent>
              {accountTypes.map((type) => <SelectItem key={type} value={type}>{t(`account.types.${type}`)}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
      </FormField>
      {showBankDetails && (
        <FormField label={t('account.currency')}>
          {(id) => (
            <Select value={value.currency} onValueChange={(c) => { if (isCurrencyCode(c)) onChange({ currency: c }); }}>
              <SelectTrigger id={id}><SelectValue /></SelectTrigger>
              <SelectContent>
                {BANK_ACCOUNT_CURRENCIES.map((c) => <SelectItem key={c} value={c}>{t(`account.currencies.${c}`)}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
        </FormField>
      )}
    </section>
  );
}

/** Αριθμός λογαριασμού + υποκατάστημα — μόνο ό,τι γράψει ο άνθρωπος (ποτέ από το IBAN, ADR-963 §4.3). */
function BankDetailsFields({ value, onChange }: FieldsProps) {
  const { t } = useTranslation('banking');
  return (
    <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <FormField label={`${t('form.accountNumber')} ${t('form.optional')}`}>
        {(id) => (
          <Input id={id} value={value.accountNumber} placeholder={t('form.accountNumberPlaceholder')}
            onChange={(e) => onChange({ accountNumber: e.target.value })} />
        )}
      </FormField>
      <FormField label={`${t('form.branch')} ${t('form.optional')}`}>
        {(id) => (
          <Input id={id} value={value.branch} placeholder={t('form.branchPlaceholder')}
            onChange={(e) => onChange({ branch: e.target.value })} />
        )}
      </FormField>
    </section>
  );
}
