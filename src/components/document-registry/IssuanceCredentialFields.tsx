'use client';

/**
 * @fileoverview ADR-915 §27 · ADR-945 §8.4 Φ3α — **το δηλωμένο προσόν** του επαγγελματία για αυτό το έγγραφο: επιλογή
 *   **μόνο** ανάμεσα στα προσόντα που επιτρέπει ο νόμος για τον εκδότη, και αριθμός μητρώου όταν το προσόν είναι άδεια.
 *   ΕΝΑ σημείο για τη φόρμα ανάθεσης του γραφείου (`RegistryIssuanceProposeForm`) **και** του ιδιώτη (`OwnerDirectAssignForm`).
 * @related RegistryIssuanceProposeForm.tsx · OwnerDirectAssignForm.tsx · issuer-qualifications.ts (ποια προσόντα)
 * @module components/document-registry/IssuanceCredentialFields
 *
 * 🔑 Εξαγωγή, όχι αντίγραφο (CHECK 3.28): μετακόμισε αυτούσιο από το `RegistryIssuanceProposeForm.tsx`.
 * 🔑 **Προσόν ≠ επάγγελμα** (§18 Ε1): ο μηχανολόγος δεν εμφανίζεται για την ταυτότητα κτιρίου. Το προσόν είναι
 *    **δηλωμένο**, και η φόρμα λέει **από ποιον**: «το γραφείο» ή «εσείς» (`host`, ο ΙΔΙΟΣ χάρτης με την κάρτα).
 */

import React, { useId } from 'react';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ISSUER_QUALIFICATION_SPECS, type IssuerQualification } from '@/config/document-validity/document-issuers';
import type { DocumentKind } from '@/config/document-validity/document-validity';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { REGISTRY_NUMBER_MAX } from '@/lib/document-validity/issuance-assignment';
import { isOneOf } from '@/lib/type-guards';
import type { IssuanceHost } from '@/types/issuance-invitation';
import { PROPERTY_MARKET_NS, qualificationText, REGISTRY_NS } from '@/components/document-registry/document-registry-labels';
import { CREDENTIAL_VOICE_KEYS, PROPOSE_KEYS } from '@/components/document-registry/issuance-labels';
import { qualificationsOf } from '@/components/document-registry/issuer-qualifications';

export interface IssuanceCredentialFieldsProps {
  /** Ποιος δηλώνει το προσόν — η φωνή της υποσημείωσης (§8.4 Φ3α). Υποχρεωτικό: καμία σιωπηλή προεπιλογή «γραφείο». */
  readonly host: IssuanceHost['kind'];
  readonly kind: DocumentKind;
  readonly qualification: IssuerQualification | null;
  readonly onQualification: (value: IssuerQualification) => void;
  readonly registryNumber: string;
  readonly onRegistryNumber: (value: string) => void;
}

export function IssuanceCredentialFields({ host, kind, qualification, onQualification, registryNumber, onRegistryNumber }: IssuanceCredentialFieldsProps): React.ReactElement {
  const { t } = useTranslation([REGISTRY_NS, PROPERTY_MARKET_NS]);
  const options = qualificationsOf(kind);
  const numberId = useId();
  const needsNumber = qualification !== null && ISSUER_QUALIFICATION_SPECS[qualification].kind === 'licence';
  return (
    <>
      <Label className="text-sm font-medium">{t(PROPOSE_KEYS.qualificationLabel)}</Label>
      <Select value={qualification ?? undefined} onValueChange={(next) => { if (isOneOf(options, next)) onQualification(next); }}>
        <SelectTrigger aria-label={t(PROPOSE_KEYS.qualificationLabel)}>
          <SelectValue placeholder={t(PROPOSE_KEYS.qualificationPlaceholder)} />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => <SelectItem key={option} value={option}>{qualificationText(t, option)}</SelectItem>)}
        </SelectContent>
      </Select>
      {needsNumber ? (
        <>
          <Label htmlFor={numberId} className="text-sm font-medium">{t(PROPOSE_KEYS.registryNumberLabel)}</Label>
          <Input id={numberId} value={registryNumber} maxLength={REGISTRY_NUMBER_MAX} onChange={(event) => onRegistryNumber(event.target.value)} />
        </>
      ) : null}
      <p className="m-0 text-xs text-muted-foreground">{t(CREDENTIAL_VOICE_KEYS[host].declared)}</p>
    </>
  );
}
