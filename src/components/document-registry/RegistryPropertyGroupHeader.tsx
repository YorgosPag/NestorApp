'use client';

/**
 * @fileoverview ADR-915 §41.6 — **η κεφαλίδα μιας ομάδας ακινήτου** στον πίνακα «Όλα τα έγγραφα» (`?group=property`):
 *   μικρογραφία **μία φορά** · όνομα ως σύνδεσμος · τύπος/εμβαδόν/όροφος · **τι μπλοκάρει** η ομάδα · πλήθη ανά κατάσταση.
 * @related RegistryGroupSection.tsx · properties/preview/PropertyPreviewHeader.tsx · lib/document-validity/document-registry-view.ts
 * @module components/document-registry/RegistryPropertyGroupHeader
 *
 * 🏆 **Linear/Gmail «Group by»**: η κεφαλίδα μεταφέρει το γονικό αντικείμενο και οι γραμμές χάνουν τη στήλη του άξονα·
 *    **Airtable**: σύνοψη ανά ομάδα. 🚀 **Πέρα από αυτούς**: η σύνοψη δεν είναι άθροισμα πεδίου αλλά απάντηση στην ερώτηση
 *    που φέρνει τον άνθρωπο εδώ — **«ποια πράξη σταματά αυτό το ακίνητο, από πότε;»** (`groupBlockersOf`, η ΙΔΙΑ κρίση με
 *    τη στήλη «Μπλοκάρει» κάθε γραμμής, συνενωμένη ανά διαδικασία).
 * 🔑 **Όνομα χωρίς κάρτα hover**: η κεφαλίδα **είναι** ήδη η προεπισκόπηση — η κάρτα θα έδειχνε την ίδια εικόνα δεύτερη φορά.
 * 🔑 **Η οθόνη δεν κρίνει τίποτα**: κατάσταση και «μπλοκάρει» έρχονται από τον διακομιστή, με το `asOf` της απόκρισης.
 */

import React, { useMemo } from 'react';

import { useTranslation } from '@/i18n/hooks/useTranslation';
import { groupBlockersOf, registryStateCountsOf } from '@/lib/document-validity/document-registry-view';
import type { RegistryRow } from '@/lib/document-validity/document-registry';
import type { DocumentRegistryResponse } from '@/services/document-registry/document-registry.types';
import { PropertyPreviewHeader } from '@/components/properties/preview/PropertyPreviewHeader';
import { REGISTRY_LINK_CLASS, RegistryPropertyLink } from '@/components/document-registry/registry-links';
import { RegistryStateBadge } from '@/components/document-registry/RegistryRowHeader';
import { BlockerList } from '@/components/document-registry/RegistryRowCells';
import type { GroupHeaderSlots } from '@/components/document-registry/RegistryGroupSection';
import { LAYOUT_KEYS } from '@/components/document-registry/registry-layout-labels';
import { CONVEYANCE_NS, LEGALITY_NS, REGISTRY_KEYS, REGISTRY_NS } from '@/components/document-registry/document-registry-labels';

interface GroupSummaryProps {
  readonly rows: readonly RegistryRow[];
  readonly registry: DocumentRegistryResponse;
}

/** «Μπλοκάρει: Μεταβίβαση · ήδη» + «Λείπει · 3 · Λήγει · 1». Χωρίς τίποτα που μπλοκάρει ⇒ καμία γραμμή «μπλοκάρει». */
function GroupSummary({ rows, registry }: GroupSummaryProps): React.ReactElement {
  const { t } = useTranslation([REGISTRY_NS, CONVEYANCE_NS, LEGALITY_NS]);
  const blockers = useMemo(() => groupBlockersOf(rows, registry.asOf), [rows, registry.asOf]);
  const counts = useMemo(() => registryStateCountsOf(rows), [rows]);
  return (
    <>
      {blockers.length > 0 ? (
        // `dl`: όρος «Μπλοκάρει» + τιμή-λίστα (μια `ul` μέσα σε `p` δεν είναι έγκυρη HTML).
        <dl className="m-0 flex flex-wrap items-baseline gap-x-2 text-sm">
          <dt className="font-medium text-foreground">{t(LAYOUT_KEYS.groupBlocking)}</dt>
          <dd className="m-0"><BlockerList blockers={blockers} registry={registry} className="flex-row flex-wrap gap-x-3" /></dd>
        </dl>
      ) : null}
      <ul aria-label={t(LAYOUT_KEYS.groupSummary)} className="m-0 flex list-none flex-wrap gap-1.5 p-0">
        {counts.map(({ state, count }) => (
          <li key={state}><RegistryStateBadge state={state} count={count} /></li>
        ))}
      </ul>
    </>
  );
}

interface RegistryPropertyGroupHeaderProps extends GroupHeaderSlots {
  readonly propertyId: string;
  readonly name: string;
  readonly rows: readonly RegistryRow[];
  readonly registry: DocumentRegistryResponse;
}

export function RegistryPropertyGroupHeader({
  propertyId, name, rows, registry, headingId, toggle,
}: RegistryPropertyGroupHeaderProps): React.ReactElement {
  const { t } = useTranslation([REGISTRY_NS, CONVEYANCE_NS, LEGALITY_NS]);
  const heading = (
    <h2 id={headingId} className="m-0 text-lg font-semibold text-foreground">
      <RegistryPropertyLink propertyId={propertyId} names={registry} className={`text-foreground ${REGISTRY_LINK_CLASS}`}>
        {name}
      </RegistryPropertyLink>{' '}
      <span className="text-sm font-normal text-muted-foreground">{t(REGISTRY_KEYS.groupCount, { count: rows.length })}</span>
    </h2>
  );
  return (
    <PropertyPreviewHeader propertyId={propertyId} heading={heading} trailing={toggle}>
      <GroupSummary rows={rows} registry={registry} />
    </PropertyPreviewHeader>
  );
}
