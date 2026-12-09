'use client';

/**
 * @fileoverview **Στοιχεία επιχείρησης — μόνο για ανάγνωση** (ADR-964).
 * @module subapps/accounting/components/setup/CompanyIdentitySummary
 *
 * Επωνυμία, ΑΦΜ, ΔΟΥ, ΓΕΜΗ, έδρα και επικοινωνία ζουν **μόνο** στην επαφή της εταιρείας (πρότυπο Odoo
 * `res.company.partner_id`). Εδώ φαίνονται, με σύνδεσμο προς τον κάτοχο — κανένα πεδίο εισαγωγής, καμία
 * «αυτόματη συμπλήρωση». Το **επάγγελμα** είναι ρόλος του Λογιστικού (κείμενο του παραστατικού) και μένει
 * επεξεργάσιμο· όταν είναι κενό, προτείνεται η περιγραφή του κύριου ΚΑΔ — με ένα κλικ, ποτέ αυτόματα.
 *
 * @compliance CLAUDE.md Enterprise Standards — zero `any`, no inline styles, semantic HTML, i18n
 */

import { useCallback } from 'react';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { EscoOccupationPicker } from '@/components/shared/EscoOccupationPicker';
import type { EscoPickerValue } from '@/types/contacts/esco-types';
import { getTaxOfficeDisplayName } from '../../data/greek-tax-offices';
import type { CompanyIdentityView } from '../../types/company';
import { CompanyBrandLogoSummary } from './CompanyBrandLogoSummary';
import { CompanyContactLink } from './CompanyContactLink';
import { SelfContactRequiredNotice } from './BankAccountsGuidance';

interface CompanyIdentitySummaryProps {
  /** `null` ⇒ φορτώνει ακόμη. */
  readonly identity: CompanyIdentityView | null;
  readonly profession: string;
  /** Έτοιμο κείμενο σφάλματος του επαγγέλματος (υποχρεωτικό στον ρόλο). */
  readonly professionError?: string;
  readonly onProfessionChange: (profession: string) => void;
}

interface IdentityRow {
  readonly label: string;
  readonly value: string | null;
}

/** Κάθε `t()` κυριολεκτικό (CHECK 3.8) — γι' αυτό οι ετικέτες έρχονται έτοιμες. */
type Translate = ReturnType<typeof useTranslation>['t'];

function seatOf(identity: CompanyIdentityView): string {
  const locality = [identity.postalCode, identity.city].filter((part) => part.trim() !== '').join(' ');
  return [identity.address, locality].filter((part) => part.trim() !== '').join(', ');
}

function rowsOf(identity: CompanyIdentityView, t: Translate): readonly IdentityRow[] {
  return [
    { label: t('setup.businessName'), value: identity.businessName },
    { label: t('setup.vatNumber'), value: identity.vatNumber },
    { label: t('setup.taxOffice'), value: identity.taxOffice === '' ? '' : getTaxOfficeDisplayName(identity.taxOffice) },
    { label: t('setup.gemiNumber'), value: identity.gemiNumber },
    { label: t('setup.address'), value: seatOf(identity) },
    { label: t('setup.phone'), value: identity.phone },
    { label: t('setup.mobile'), value: identity.mobile },
    { label: t('setup.email'), value: identity.email },
    { label: t('setup.website'), value: identity.website },
  ];
}

function IdentityFacts({ identity }: { readonly identity: CompanyIdentityView }) {
  const { t } = useTranslation('accounting');
  return (
    // Το HTML επιτρέπει `<div>` ως ομάδα όρου/τιμής μέσα σε `<dl>` — όχι `<section>`.
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 md:grid-cols-2">
      {rowsOf(identity, t).map((row) => (
        <div key={row.label} className="space-y-0.5">
          <dt className="text-xs text-muted-foreground">{row.label}</dt>
          <dd className="text-sm">{row.value?.trim() ? row.value : t('setup.identity.notSet')}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Πού ζουν τα στοιχεία: σύνδεσμος στην επαφή, ή — χωρίς επαφή — το παλιό αντίγραφο και η κάρτα σύνδεσης. */
function IdentityOwnership({ identity }: { readonly identity: CompanyIdentityView }) {
  const { t } = useTranslation('accounting');
  if (identity.selfContactId === null) {
    return (
      <>
        <p className="text-sm text-muted-foreground">{t('setup.identity.legacyNotice')}</p>
        <SelfContactRequiredNotice />
      </>
    );
  }
  return (
    <p className="text-sm text-muted-foreground">
      {t('setup.identity.description')} <CompanyContactLink contactId={identity.selfContactId} tab="basicInfo" />
    </p>
  );
}

function ProfessionField({ identity, profession, professionError, onProfessionChange }: CompanyIdentitySummaryProps) {
  const { t } = useTranslation('accounting');
  const handlePick = useCallback((value: EscoPickerValue) => onProfessionChange(value.profession), [onProfessionChange]);
  const suggestion = identity?.mainKad?.description.trim() ?? '';
  return (
    <fieldset className="space-y-2">
      <Label>{t('setup.profession')} *</Label>
      <EscoOccupationPicker value={profession} onChange={handlePick} placeholder={t('setup.profession')} />
      <p className="text-xs text-muted-foreground">{t('setup.identity.professionHint')}</p>
      {professionError && <p role="alert" className="text-sm text-destructive">{professionError}</p>}
      {profession.trim() === '' && suggestion !== '' && (
        <Button type="button" variant="outline" size="sm" onClick={() => onProfessionChange(suggestion)}>
          {t('setup.identity.professionSuggestion', { description: suggestion })}
        </Button>
      )}
    </fieldset>
  );
}

export function CompanyIdentitySummary(props: CompanyIdentitySummaryProps) {
  const { t } = useTranslation('accounting');
  const { identity } = props;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('setup.basicInfo')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* ADR-ACC-018 §17: το λογότυπο των παραστατικών — αλλάζει ΜΟΝΟ στις Ρυθμίσεις εταιρείας (μία πηγή). */}
        <CompanyBrandLogoSummary />
        {identity === null ? <Spinner size="small" /> : (
          <>
            <IdentityOwnership identity={identity} />
            <IdentityFacts identity={identity} />
          </>
        )}
        <ProfessionField {...props} />
      </CardContent>
    </Card>
  );
}
