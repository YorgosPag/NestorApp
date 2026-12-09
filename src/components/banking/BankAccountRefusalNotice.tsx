'use client';

/**
 * @fileoverview Η άρνηση του server κάτω από μια φόρμα λογαριασμού — Επαφές και Λογιστικό (ADR-963 §4.8 · Ε4)
 * @description Ένα μήνυμα (κλειδί `banking:*` από τον ΕΝΑ πίνακα `bank-account-refusals`) και, όταν ο server είπε
 *   «υπάρχει ήδη **ανενεργός** με αυτό το IBAN», ένα κουμπί που τον επανενεργοποιεί **εδώ** — ένας λογαριασμός ανά IBAN,
 *   ποτέ δεύτερος, και ο άνθρωπος δεν ψάχνει στη λίστα (το Odoo δίνει μόνο το μήνυμα «Please unarchive it instead»).
 *   Η επανενεργοποίηση περνά από τον ίδιο γραφέα με το κουμπί της λίστας· άρνηση της ⇒ το δικό της μήνυμα, εδώ.
 * @compliance CLAUDE.md Enterprise Standards — zero `any`, no inline styles, semantic HTML, i18n
 */

import { useState } from 'react';
import { RotateCcw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useTranslation } from '@/i18n/hooks/useTranslation';

import { bankAccountRefusalKey } from './bank-account-refusals';

interface BankAccountRefusalNoticeProps {
  /** Κλειδί `banking:*` της άρνησης, ή `null` ⇒ τίποτα. */
  messageKey: string | null;
  /** Ο υπάρχων ανενεργός λογαριασμός (άρνηση `InactiveDuplicateBankAccountError`), ή `null`. */
  reactivatableAccountId: string | null;
  /** Επανενεργοποίηση του υπάρχοντος· χωρίς αυτό ⇒ μόνο το μήνυμα. */
  onReactivate?: (accountId: string) => Promise<void>;
  disabled?: boolean;
}

/** Η αποστολή της επανενεργοποίησης: μία τη φορά, αποτυχία ⇒ κλειδί μηνύματος (ποτέ σιωπή). */
function useReactivation(onReactivate: BankAccountRefusalNoticeProps['onReactivate']) {
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const reactivate = async (accountId: string) => {
    if (!onReactivate || pending) return;
    setPending(true);
    setFailure(null);
    try {
      await onReactivate(accountId);
    } catch (cause) {
      setFailure(bankAccountRefusalKey(cause));
    } finally {
      setPending(false);
    }
  };
  return { pending, failure, reactivate };
}

export function BankAccountRefusalNotice({ messageKey, reactivatableAccountId, onReactivate, disabled = false }: BankAccountRefusalNoticeProps) {
  const { t } = useTranslation('banking');
  const { pending, failure, reactivate } = useReactivation(onReactivate);
  if (messageKey === null) return null;
  const offer = reactivatableAccountId !== null && onReactivate !== undefined;

  return (
    <section role="alert" className="space-y-2 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
      <p>{t(messageKey)}</p>
      {offer && (
        <Button type="button" size="sm" variant="outline" disabled={disabled || pending} onClick={() => void reactivate(reactivatableAccountId)}>
          {pending ? <Spinner size="small" className="mr-2" /> : <RotateCcw className="mr-2 size-4" />}
          {t('refusals.reactivateExisting')}
        </Button>
      )}
      {failure && <p>{t(failure)}</p>}
    </section>
  );
}
