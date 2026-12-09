'use client';

/**
 * @fileoverview **Ο ΚΑΔ του παραστατικού** — επιλογή ανάμεσα στους ΚΑΔ της επαφής της εταιρείας (ADR-964).
 * @module subapps/accounting/components/invoices/forms/IssuerKadSelect
 *
 * Προεπιλογή ο **κύριος**. Η λίστα είναι οι ΚΑΔ της επαφής (`identityKads`) — η ΜΙΑ πηγή· ο διακομιστής ξαναελέγχει
 * ότι ο κωδικός ανήκει στην επαφή (`ISSUER_KAD_NOT_ON_CONTACT`). Με έναν ή κανέναν ΚΑΔ δεν υπάρχει επιλογή ⇒ τίποτα.
 *
 * 🔑 Το Radix Select δεσμεύει το `''` (CHECK 3.48): «κύριος» = ο κωδικός του, ποτέ κενό `SelectItem`.
 *
 * @compliance CLAUDE.md Enterprise Standards — zero `any`, no inline styles, semantic HTML, i18n
 */

import { useTranslation } from '@/i18n/hooks/useTranslation';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { identityKads } from '@/lib/company/company-identity';
import type { CompanyIdentityView } from '../../../types/company';

const ISSUER_KAD_FIELD_ID = 'issuerKad';

interface IssuerKadSelectProps {
  readonly identity: CompanyIdentityView | null;
  /** `''` ⇒ ο κύριος ΚΑΔ. */
  readonly value: string;
  readonly onChange: (code: string) => void;
}

export function IssuerKadSelect({ identity, value, onChange }: IssuerKadSelectProps) {
  const { t } = useTranslation('accounting');
  const kads = identity === null ? [] : identityKads(identity);
  if (kads.length < 2) return null;
  // Χωρίς επιλογή ⇒ ο κύριος (ίδια κρίση με τον διακομιστή, `resolveIssuerKad`)· χωρίς κύριο ⇒ καμία ένδειξη.
  const selected = value === '' ? identity?.mainKad?.code ?? '' : value;
  return (
    <fieldset>
      <Label htmlFor={ISSUER_KAD_FIELD_ID}>{t('invoices.issuerKad')}</Label>
      <Select value={selected} onValueChange={onChange}>
        <SelectTrigger id={ISSUER_KAD_FIELD_ID}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {kads.map((kad) => (
            <SelectItem key={kad.code} value={kad.code}>{`${kad.code} — ${kad.description}`}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </fieldset>
  );
}
