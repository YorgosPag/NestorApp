'use client';

/**
 * @fileoverview Καθοδήγηση στη Ρύθμιση → Τραπεζικοί λογαριασμοί (ADR-963 §4.8)
 * @description Τρία πράγματα που λείπουν από μια απλή λίστα:
 *   1. **Επεξήγηση όρων** — «Κύριος» (της επαφής) ≠ «Προεπιλογή τιμολογίων» (του Λογιστικού). Ήταν η πηγή της
 *      σύγχυσης «Κύριος = όχι» (2026-12-08).
 *   2. **Πρόταση προεπιλογής** — κανένας λογαριασμός δεν τυπώνεται ως προεπιλογή ⇒ ένα κλικ, **ποτέ** αυτόματα (BEC).
 *   3. **Χώρος χωρίς επαφή** — δεν υπάρχει κάτοχος ⇒ δεν υπάρχουν λογαριασμοί: η ΙΔΙΑ κάρτα σύνδεσης του ADR-951
 *      (`SelfContactSection`), όχι αντίγραφο· καμία αυτόματη σύνδεση.
 * @compliance CLAUDE.md Enterprise Standards — zero `any`, no inline styles, semantic HTML, i18n
 */

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { Lightbulb } from 'lucide-react';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useWorkspaceIdentityRefresh } from '@/contexts/WorkspaceIdentityContext';
import { bankAccountRefusalKey } from '@/components/banking/bank-account-refusals';
import { formatIBAN } from '@/types/contacts/banking';
import type { BankAccountConfig } from '../../types';
import { invoiceDefaultSuggestionOf } from './bank-account-form-state';

/**
 * Η κάρτα σύνδεσης του ADR-951 φορτώνεται **μόνο** όταν ο χώρος δεν έχει επαφή: στατική εισαγωγή θα έβαζε το
 * namespace `org-structure` στο σύγχρονο i18n της Ρύθμισης Λογιστικού για κάθε επίσκεψη (CHECK 3.34 · ADR-744).
 */
const SelfContactSection = dynamic(
  () => import('@/components/settings/company/self-contact/SelfContactSection').then((module) => ({ default: module.SelfContactSection })),
  { ssr: false },
);

/** «Κύριος ή Προεπιλογή;» — σύντομη, αναδιπλούμενη εξήγηση (`<details>`, χωρίς JavaScript). */
export function BankAccountTermsHelp() {
  const { t } = useTranslation('banking');
  return (
    <details className="rounded-md border p-3 text-sm">
      <summary className="cursor-pointer font-medium">{t('help.termsTitle')}</summary>
      <dl className="mt-2 space-y-2 text-muted-foreground">
        <dt className="font-medium text-foreground">{t('account.primaryAccount')}</dt>
        <dd>{t('help.primary')}</dd>
        <dt className="font-medium text-foreground">{t('invoicing.isDefaultForInvoices')}</dt>
        <dd>{t('help.defaultForInvoices')}</dd>
      </dl>
    </details>
  );
}

interface InvoiceDefaultSuggestionProps {
  accounts: readonly BankAccountConfig[];
  /** Ορίζει τον λογαριασμό ως εμφανιζόμενο + προεπιλογή (ο γραφέας ρόλου επιβάλλει «ακριβώς ένας»). */
  onApply: (accountId: string) => Promise<unknown>;
}

/** Πρόταση «ορισμός ως προεπιλογή τιμολογίων» — μόνο όταν λείπει προεπιλογή. */
export function InvoiceDefaultSuggestion({ accounts, onApply }: InvoiceDefaultSuggestionProps) {
  const { t } = useTranslation('banking');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const candidate = invoiceDefaultSuggestionOf(accounts);
  if (candidate === null) return null;

  const apply = async () => {
    setBusy(true);
    setFailure(null);
    try {
      await onApply(candidate.accountId);
    } catch (cause) {
      setFailure(bankAccountRefusalKey(cause));
    } finally {
      setBusy(false);
    }
  };

  const messageKey = candidate.isPrimary === true ? 'invoicing.suggestPrimary' : 'invoicing.suggestFirst';
  return (
    <Alert>
      <Lightbulb className="size-4" aria-hidden />
      <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
        <span>{t(messageKey, { bank: candidate.bankName, iban: formatIBAN(candidate.iban) })}</span>
        <Button type="button" size="sm" variant="outline" onClick={() => void apply()} disabled={busy}>
          {busy && <Spinner size="small" className="mr-2" />}
          {t('invoicing.applySuggestion')}
        </Button>
        {failure && <span role="alert" className="w-full text-destructive">{t(failure)}</span>}
      </AlertDescription>
    </Alert>
  );
}

/** Ο χώρος δεν έχει επαφή: εξήγηση + η κάρτα σύνδεσης του ADR-951 (ίδιο συστατικό με τις Ρυθμίσεις εταιρείας). */
export function SelfContactRequiredNotice() {
  const { t } = useTranslation('banking');
  const refreshIdentity = useWorkspaceIdentityRefresh();
  return (
    <section className="space-y-3">
      <p className="text-sm text-muted-foreground">{t('invoicing.selfContactRequired')}</p>
      <SelfContactSection onBrandLogoChanged={refreshIdentity} />
    </section>
  );
}
