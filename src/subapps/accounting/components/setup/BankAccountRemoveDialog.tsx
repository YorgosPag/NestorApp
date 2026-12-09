'use client';

/**
 * @fileoverview Διάλογος διαγραφής τραπεζικού λογαριασμού (ADR-963 §4.5.1)
 * @description Ρωτά πρώτα τον server τι θα γίνει (`GET …/removal`): οριστική διαγραφή (δεν χρησιμοποιήθηκε) ·
 *   απόκρυψη (χρησιμοποιήθηκε — τα παραστατικά μένουν ως έχουν) · άρνηση (ενεργός / προεπιλογή / χωρίς δικαίωμα).
 *   Δείχνει τράπεζα, ετικέτα και IBAN με απόκρυψη, και ζητά τα 4 τελευταία ψηφία (πρότυπο GitHub «type to confirm»)·
 *   ο server τα ξαναελέγχει. Μένει ανοιχτός ώσπου να απαντήσει ο server· αποτυχία ⇒ μήνυμα, όχι κλείσιμο.
 * @compliance CLAUDE.md Enterprise Standards — zero `any`, no inline styles, semantic HTML, i18n
 */

import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { COLLECTIONS } from '@/config/firestore-collections';
import {
  BANK_ACCOUNT_CONFIRMATION_DIGITS, maskIbanForConfirmation, matchesConfirmationDigits,
  type BankAccountRemovalPreview,
} from '@/config/banking/bank-account-removal';
import { namedBankAccountRefusalKey } from '@/components/banking/bank-account-refusals';
import { BankAccountMutationError } from '@/services/banking/bank-account-mutation-error';
import type { BankAccountConfig } from '../../types';
import type { UseCompanyBankAccountsReturn } from '../../hooks/useCompanyBankAccounts';

/** Η συλλογή που αναφέρει τον λογαριασμό ⇒ κλειδί (`accounting`)· άγνωστη ⇒ «άλλες εγγραφές». */
const USAGE_KEY: Readonly<Record<string, string>> = {
  [COLLECTIONS.ACCOUNTING_INVOICES]: 'setup.bankAccounts.remove.usage.accounting_invoices',
  [COLLECTIONS.ACCOUNTING_BANK_TRANSACTIONS]: 'setup.bankAccounts.remove.usage.accounting_bank_transactions',
  [COLLECTIONS.ACCOUNTING_IMPORT_BATCHES]: 'setup.bankAccounts.remove.usage.accounting_import_batches',
};
const OTHER_USAGE_KEY = 'setup.bankAccounts.remove.usage.other';

type PreviewState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly preview: BankAccountRemovalPreview }
  | { readonly status: 'forbidden' }
  | { readonly status: 'failed' };

const isForbidden = (cause: unknown) => cause instanceof BankAccountMutationError && cause.statusCode === 403;

/** Η προεπισκόπηση του τρέχοντος λογαριασμού — παλιά απάντηση (άλλος λογαριασμός) δεν σκεπάζει νεότερη. */
function useRemovalPreview(account: BankAccountConfig | null, previewRemoval: UseCompanyBankAccountsReturn['previewRemoval']) {
  const [state, setState] = useState<PreviewState>({ status: 'loading' });
  const ticket = useRef(0);
  useEffect(() => {
    if (account === null) return;
    const current = ++ticket.current;
    setState({ status: 'loading' });
    previewRemoval(account.accountId).then(
      (preview) => { if (current === ticket.current) setState({ status: 'ready', preview }); },
      (cause: unknown) => { if (current === ticket.current) setState({ status: isForbidden(cause) ? 'forbidden' : 'failed' }); },
    );
  }, [account, previewRemoval]);
  return state;
}

/** Το κείμενο της κατάστασης: τι θα γίνει, ή γιατί δεν γίνεται. */
function RemovalExplanation({ state }: { state: PreviewState }) {
  const { t } = useTranslation('accounting');
  if (state.status === 'loading') {
    return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Spinner size="small" />{t('setup.bankAccounts.remove.checking')}</p>;
  }
  if (state.status !== 'ready') {
    const key = state.status === 'forbidden' ? 'setup.bankAccounts.remove.forbidden' : 'setup.bankAccounts.remove.checkFailed';
    return <p role="alert" className="text-sm text-destructive">{t(key)}</p>;
  }
  const { preview } = state;
  if (preview.blockedBy !== null) {
    const key = preview.blockedBy === 'active' ? 'setup.bankAccounts.remove.blockedActive' : 'setup.bankAccounts.remove.blockedDefault';
    return <p role="alert" className="text-sm text-destructive">{t(key)}</p>;
  }
  const label = (collection: string) => t(USAGE_KEY[collection] ?? OTHER_USAGE_KEY);
  if (preview.usageUnknown) {
    const failed = preview.usage.filter((entry) => entry.count < 0).map((entry) => label(entry.collection)).join(', ');
    return <p role="alert" className="text-sm text-destructive">{t('setup.bankAccounts.remove.usageUnknown', { failed })}</p>;
  }
  if (preview.outcome === null) return <p role="alert" className="text-sm text-destructive">{t('setup.bankAccounts.remove.checkFailed')}</p>;
  const explanation = preview.outcome === 'deleted'
    ? t('setup.bankAccounts.remove.deleteExplanation')
    : t('setup.bankAccounts.remove.archiveExplanation', { usage: preview.usage.map((entry) => label(entry.collection)).join(', ') });
  return (
    <>
      <p className="text-sm">{explanation}</p>
      <p className="text-sm text-muted-foreground">{t('setup.bankAccounts.remove.checked', { checked: preview.checked.map(label).join(', ') })}</p>
    </>
  );
}

interface BankAccountRemoveDialogProps {
  /** `null` ⇒ κλειστός */
  account: BankAccountConfig | null;
  onClose: () => void;
  previewRemoval: UseCompanyBankAccountsReturn['previewRemoval'];
  removeAccount: UseCompanyBankAccountsReturn['removeAccount'];
}

/** Τα ψηφία, το μήνυμα αποτυχίας και η αποστολή — ο server ξαναελέγχει τα πάντα. */
function useRemoveConfirmation(
  account: BankAccountConfig | null, removeAccount: UseCompanyBankAccountsReturn['removeAccount'], onClose: () => void,
) {
  const { t } = useTranslation('accounting');
  const { t: tb } = useTranslation('banking');
  const [digits, setDigits] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const digitsMatch = account !== null && matchesConfirmationDigits(account.iban, digits);

  const close = () => { setDigits(''); setFailure(null); onClose(); };

  const confirm = async () => {
    if (account === null || !digitsMatch) return;
    try {
      await removeAccount(account.accountId, digits);
      close();
    } catch (cause) {
      const named = namedBankAccountRefusalKey(cause);
      if (named !== null) setFailure(tb(named));
      else setFailure(t(isForbidden(cause) ? 'setup.bankAccounts.remove.forbidden' : 'setup.bankAccounts.remove.failed'));
    }
  };

  return { digits, setDigits, failure, digitsMatch, close, confirm };
}

export function BankAccountRemoveDialog({ account, onClose, previewRemoval, removeAccount }: BankAccountRemoveDialogProps) {
  const { t } = useTranslation('accounting');
  const digitsId = useId();
  const state = useRemovalPreview(account, previewRemoval);
  const { digits, setDigits, failure, digitsMatch, close, confirm } = useRemoveConfirmation(account, removeAccount, onClose);
  const outcome = state.status === 'ready' ? state.preview.outcome : null;
  const summary = account === null ? '' : [account.bankName, account.label, maskIbanForConfirmation(account.iban)]
    .filter(Boolean).join(' · ');

  return (
    <ConfirmDialog
      open={account !== null}
      onOpenChange={(open) => { if (!open) close(); }}
      title={t('setup.bankAccounts.remove.title')}
      description={summary}
      confirmText={t(outcome === 'archived' ? 'setup.bankAccounts.remove.confirmArchive' : 'setup.bankAccounts.remove.confirmDelete')}
      variant="destructive"
      keepOpenWhilePending
      disabled={outcome === null || !digitsMatch}
      onConfirm={confirm}
    >
      <section className="space-y-3">
        <RemovalExplanation state={state} />
        {outcome !== null && (
          <fieldset className="space-y-1">
            <Label htmlFor={digitsId}>{t('setup.bankAccounts.remove.digitsLabel')}</Label>
            <Input
              id={digitsId} autoComplete="off" maxLength={BANK_ACCOUNT_CONFIRMATION_DIGITS}
              className="w-28 font-mono" value={digits} onChange={(event) => setDigits(event.target.value)}
            />
          </fieldset>
        )}
        {failure && <p role="alert" className="text-sm text-destructive">{failure}</p>}
      </section>
    </ConfirmDialog>
  );
}
