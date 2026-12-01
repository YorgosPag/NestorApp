'use client';

/**
 * @fileoverview ADR-915 §43 — **το κουμπί της εξωτερικής υπηρεσίας** (myAADE · e-ΕΦΚΑ): «Έκδοση από <αρχή>», σε νέα
 *   καρτέλα. ΕΝΑ σημείο για την κάρτα («Επόμενο βήμα») και για τον πίνακα (ενέργεια της γραμμής).
 * @related RegistryNextStep.tsx · RegistryRowAction.tsx · config/document-validity/document-issuers.ts (`AUTHORITY_SERVICE_SPECS`)
 * @module components/document-registry/RegistryAuthorityLink
 *
 * 🔑 Ζει σε **δικό του** αρχείο: ο πίνακας (πρώτο καρέ) δεν σέρνει την κάρτα ανάθεσης στην κλειστότητα (CHECK 3.34).
 * ⚠️ Εξωτερική πύλη ⇒ `target="_blank"` + `rel="noopener noreferrer"` + δήλωση για τους αναγνώστες οθόνης (ίδιο ιδίωμα
 *    με το `LicenceStatement`) + ορατό εικονίδιο. `useId`: το ίδιο είδος εμφανίζεται σε ΠΟΛΛΕΣ γραμμές.
 */

import React from 'react';
import { ExternalLink } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { AUTHORITY_SERVICE_SPECS, type AuthorityService } from '@/config/document-validity/document-issuers';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import {
  ISSUER_AUTHORITY_LABEL_KEYS,
  NEXT_STEP_KEYS,
  REGISTRY_NS,
  SELF_SERVICE_ACTION_KEYS,
} from '@/components/document-registry/document-registry-labels';

/**
 * ADR-915 §47 — **το ΕΝΑ εξωτερικό κουμπί**: νέα καρτέλα, `noopener noreferrer`, δήλωση για αναγνώστες οθόνης, ορατό
 * εικονίδιο. Το μοιράζονται η υπηρεσία αρχής (παρακάτω) και ο δημόσιος έλεγχος του οδηγού (ΔΕΔΔΗΕ, `publicLookup`).
 */
export function ExternalServiceButton({ href, label }: { readonly href: string; readonly label: string }): React.ReactElement {
  const { t } = useTranslation([REGISTRY_NS]);
  const hintId = React.useId();
  return (
    <>
      <Button asChild variant="outline" size="sm" className="w-fit">
        <a href={href} target="_blank" rel="noopener noreferrer" aria-describedby={hintId}>
          {label}
          <ExternalLink className="size-3" aria-hidden="true" />
        </a>
      </Button>
      <span id={hintId} className="sr-only">{t(NEXT_STEP_KEYS.opensInNewTab)}</span>
    </>
  );
}

/** ADR-949 Α-1: η ετικέτα ακολουθεί την πράξη της υπηρεσίας (`issue` ⇒ «Έκδοση από …» · `lookup` ⇒ «Αναζήτηση στο …»). */
export function RegistryAuthorityLink({ service }: { readonly service: AuthorityService }): React.ReactElement {
  const { t } = useTranslation([REGISTRY_NS]);
  const { authority, action, entryUrl } = AUTHORITY_SERVICE_SPECS[service];
  const label = t(SELF_SERVICE_ACTION_KEYS[action], { authority: t(ISSUER_AUTHORITY_LABEL_KEYS[authority]) });
  return <ExternalServiceButton href={entryUrl} label={label} />;
}
