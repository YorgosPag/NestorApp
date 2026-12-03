'use client';

/**
 * **Η ενότητα «Ενεργειακό πιστοποιητικό» της φόρμας αγγελίας** (ADR-777 §8.94.11 · ADR-842 Α2 εξαίρεση · ADR-959).
 * @related `components/shared/energy-certificate/EnergyCertificateFields.tsx` (τα πεδία — τα ΙΔΙΑ με το γραφείο) ·
 *   `lib/owner-property/owner-property-energy-form.ts` (η γέφυρα φόρμας) · `energyAnswerPublishable` (η πύλη)
 *
 * 🔑 Ο ν. 4122/2013 (άρθ. 12 §4) ζητά την κλάση σε **κάθε** αγγελία, και η αγγελία ιδιώτη γεννιέται δημοσιευμένη —
 *   άρα η ερώτηση τίθεται εδώ, **πριν** την καταχώρηση. Επιλογές «χωρίς κλάση»: μόνο όσες δημοσιεύονται
 *   (`PUBLISHABLE_ENERGY_ABSENCES`)· το «υπό έκδοση» δεν προσφέρεται (πρακτική idealista · ImmoScout24 · Rightmove).
 * 🔑 Κάθε αλλαγή είναι `applyEnergyCertificatePatch` πάνω στον ΕΝΑΝ αναγνώστη — ο ίδιος κανόνας με τον server.
 * 🔑 **«Συμπλήρωση από ΠΕΑ» ΚΑΙ ΚΑΤΑ ΤΗ ΔΗΜΙΟΥΡΓΙΑ**: το PDF ανεβαίνει στον **φάκελο** του ακινήτου (γεννιέται, αν
 *   χρειαστεί, με το πρώτο ανέβασμα) και η πρόταση συγκρίνεται με το ΠΕΑ **της φόρμας** — ό,τι βλέπει ο άνθρωπος.
 *   🏆 Οι μεγάλοι (idealista · ImmoScout24 · Rightmove) ζητούν την κλάση με το χέρι· εδώ ο άνθρωπος ανεβάζει το
 *   χαρτί που ήδη έχει και η φόρμα συμπληρώνεται, με την ημερομηνία διασταυρωμένη με το έγγραφο στον γραφέα.
 */

import React from 'react';
import { useFormContext } from 'react-hook-form';

import { FormFieldset } from '@/components/shared/forms/form-field-primitives';
import { EnergyCertificateFields } from '@/components/shared/energy-certificate/EnergyCertificateFields';
import { EnergyCertificateImport } from '@/components/shared/energy-certificate/EnergyCertificateImport';
import { usePropertyDossierImportPort } from '@/hooks/energy-certificate/useEnergyCertificateImportPorts';
import { useListingFormDossier } from '@/hooks/owner-property/useListingFormDossier';
import type { FormDossier } from '@/hooks/owner-property/usePropertyDossierBirth';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import {
  PUBLISHABLE_ENERGY_ABSENCES,
  applyEnergyCertificatePatch,
  readEnergyCertificate,
  type EnergyCertificate,
  type EnergyCertificatePatch,
} from '@/lib/energy-certificate/energy-certificate';
import { energyImportSubjectOf } from '@/lib/owner-property/owner-property-energy-form';
import type { OwnerPropertyFormValues } from '@/lib/owner-property/owner-property-form-values';

import { offerFormTargetProps } from './offer-form-target-focus';
import type { OwnerPropertyEnergyFieldProps } from './owner-listing-section-surface-props';

const K = 'property-market:offer.energy';


interface ImportSlotProps {
  readonly certificate: EnergyCertificate;
  readonly onApply: (patch: EnergyCertificatePatch) => void;
}

/** Η θύρα ζει **μόνο** όταν υπάρχει φάκελος — υπο-component, ώστε τα hooks της να μην καλούνται υπό συνθήκη. */
function DossierEnergyImport({ dossier, certificate, onApply }: ImportSlotProps & { readonly dossier: FormDossier }) {
  const { getValues } = useFormContext<OwnerPropertyFormValues>();
  // Σταθερή αναφορά (`getValues` δεν αλλάζει) · διαβάζεται τη στιγμή της ανάγνωσης, όχι στην απόδοση.
  const subject = React.useCallback(() => energyImportSubjectOf(getValues()), [getValues]);
  const port = usePropertyDossierImportPort(dossier, subject);
  return <EnergyCertificateImport port={port} current={certificate} onApply={onApply} disabled={false} commit="form-save" />;
}

function EnergyImportSlot({ userId, dossierId, dossierExists, ...slot }: OwnerPropertyEnergyFieldProps & ImportSlotProps) {
  const dossier = useListingFormDossier(userId, dossierId ?? '', dossierExists);
  if (dossier === null || dossierId === null) return null;
  return <DossierEnergyImport dossier={dossier} {...slot} />;
}

export function OwnerPropertyEnergyField(props: OwnerPropertyEnergyFieldProps) {
  const { t } = useTranslation(['property-market']);
  const { watch, setValue } = useFormContext<OwnerPropertyFormValues>();
  const certificate = readEnergyCertificate(watch('energy'));

  const onChange = (patch: EnergyCertificatePatch): void => {
    setValue('energy', applyEnergyCertificatePatch(certificate, patch), { shouldDirty: true, shouldValidate: true });
  };

  return (
    <div {...offerFormTargetProps('energy')}>
      <FormFieldset legend={t(`${K}.legend`)} help={t(`${K}.help`)}>
        <EnergyCertificateFields
          value={certificate}
          onChange={onChange}
          disabled={false}
          idPrefix="offer"
          absences={PUBLISHABLE_ENERGY_ABSENCES}
          importSlot={<EnergyImportSlot {...props} certificate={certificate} onApply={onChange} />}
        />
      </FormFieldset>
    </div>
  );
}
