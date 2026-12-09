'use client';

/**
 * @fileoverview **Κωδικοί Δραστηριότητας (ΚΑΔ) — μόνο για ανάγνωση** (ADR-964).
 * @module subapps/accounting/components/setup/CompanyKadSummary
 *
 * Κύριος και δευτερεύοντες ΚΑΔ ζουν **μόνο** στην καρτέλα «Δραστηριότητες & ΚΑΔ» της επαφής της εταιρείας
 * (`customFields.activities`, αναγνώστης `resolveActivities`). Η Ρύθμιση τους δείχνει, με σύνδεσμο που ανοίγει
 * κατευθείαν εκείνη την καρτέλα — κανένα πεδίο, καμία «Προσθήκη ΚΑΔ».
 *
 * @compliance CLAUDE.md Enterprise Standards — zero `any`, no inline styles, semantic HTML, i18n
 */

import { useTranslation } from '@/i18n/hooks/useTranslation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import type { CompanyIdentityView, KadEntry } from '../../types/company';
import { CompanyContactLink } from './CompanyContactLink';

/** Η καρτέλα της επαφής όπου ζουν οι ΚΑΔ (id ενότητας `config/company-gemi/sections/activities`). */
const KAD_CONTACT_TAB = 'activities';

interface CompanyKadSummaryProps {
  /** `null` ⇒ φορτώνει ακόμη. */
  readonly identity: CompanyIdentityView | null;
}

function KadLine({ kad }: { readonly kad: KadEntry }) {
  return (
    <li className="text-sm">
      <span className="font-mono">{kad.code}</span>
      {kad.description.trim() !== '' && <span className="text-muted-foreground"> — {kad.description}</span>}
    </li>
  );
}

function KadLists({ identity }: { readonly identity: CompanyIdentityView }) {
  const { t } = useTranslation('accounting');
  if (identity.mainKad === null && identity.secondaryKads.length === 0) {
    return <p className="text-sm text-muted-foreground">{t('setup.identity.noKads')}</p>;
  }
  return (
    <>
      <section className="space-y-1">
        <h3 className="text-sm font-medium">{t('setup.mainKad')}</h3>
        <ul>{identity.mainKad === null ? <li className="text-sm">{t('setup.identity.notSet')}</li> : <KadLine kad={identity.mainKad} />}</ul>
      </section>
      <section className="space-y-1">
        <h3 className="text-sm font-medium">{t('setup.secondaryKads')}</h3>
        {identity.secondaryKads.length === 0
          ? <p className="text-sm text-muted-foreground">{t('setup.noSecondaryKads')}</p>
          : <ul className="space-y-1">{identity.secondaryKads.map((kad, index) => <KadLine key={`${kad.code}-${index}`} kad={kad} />)}</ul>}
      </section>
    </>
  );
}

export function CompanyKadSummary({ identity }: CompanyKadSummaryProps) {
  const { t } = useTranslation('accounting');
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('setup.kadSection')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {identity === null ? <Spinner size="small" /> : (
          <>
            <p className="text-sm text-muted-foreground">
              {t('setup.identity.kadDescription')}{' '}
              {identity.selfContactId !== null && <CompanyContactLink contactId={identity.selfContactId} tab={KAD_CONTACT_TAB} />}
            </p>
            <KadLists identity={identity} />
          </>
        )}
      </CardContent>
    </Card>
  );
}
