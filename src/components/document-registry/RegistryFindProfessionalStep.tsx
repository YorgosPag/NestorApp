'use client';

/**
 * @fileoverview ADR-915 §24 · §47 — **«Βρες επαγγελματία»**: ο κατάλογος ήδη φιλτραρισμένος στο **προσόν** που μπορεί να
 *   υπογράψει το έγγραφο και στον δήμο του ακινήτου. ΕΝΑ σημείο για το «Επόμενο βήμα» και τον οδηγό εγγράφου.
 * @related RegistryNextStep.tsx · RegistryDocumentGuide.tsx · components/mandate/agency-directory-route.ts
 * @module components/document-registry/RegistryFindProfessionalStep
 *
 * 🔑 Δικό του αρχείο: ο οδηγός της μόνιμης υποχρέωσης **δεν** σέρνει την κάρτα ανάθεσης (`RegistryIssuanceStep`) στην
 *    κλειστότητά του. Εσωτερικός σύνδεσμος ⇒ **μόνο** από το σύνορο πλοήγησης (CHECK 3.61).
 */

import React from 'react';

import { Button } from '@/components/ui/button';
import { documentIssuerSearchHref } from '@/components/mandate/agency-directory-route';
import type { DocumentKind } from '@/config/document-validity/document-validity';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { Link } from '@/lib/workspace/navigation';
import { NEXT_STEP_KEYS, REGISTRY_NS } from '@/components/document-registry/document-registry-labels';

export interface FindProfessionalStepProps {
  readonly kind: DocumentKind;
  /** Ο δήμος του ακινήτου — `null` = δεν αποδεικνύεται (ο κατάλογος ανοίγει για όλη την Ελλάδα και το λέει). */
  readonly areaId: string | null;
}

export function FindProfessionalStep({ kind, areaId }: FindProfessionalStepProps): React.ReactElement {
  const { t } = useTranslation([REGISTRY_NS]);
  return (
    <li className="flex flex-col gap-1">
      <Button asChild variant="outline" size="sm" className="w-fit">
        <Link href={documentIssuerSearchHref(kind, areaId)}>{t(NEXT_STEP_KEYS.findProfessional)}</Link>
      </Button>
      {/* ⚠️ Τριαδικός ΜΕΣΑ στο `t(…)`: ο γεννήτορας του route slice λύνει στατικά μόνο αυτή τη μορφή. */}
      <p className="m-0 text-xs text-muted-foreground">
        {t(areaId !== null ? NEXT_STEP_KEYS.findProfessionalNear : NEXT_STEP_KEYS.findProfessionalAnywhere)}
      </p>
    </li>
  );
}
