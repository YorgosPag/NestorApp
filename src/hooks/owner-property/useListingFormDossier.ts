'use client';

/**
 * @fileoverview **Ο ΦΑΚΕΛΟΣ ΟΠΩΣ ΤΟΝ ΞΕΡΕΙ Η ΦΟΡΜΑ ΑΓΓΕΛΙΑΣ** — όνομα, είδος, ύπαρξη (ADR-866 Φ1.3β · §2.11.8 ·
 * ADR-777 §8.94.11).
 * @related hooks/owner-property/usePropertyDossierBirth.ts (η γέννηση) ·
 *   components/owner-property/form/OwnerPropertyDossierField.tsx (φωτογραφίες · σχέδια) ·
 *   components/owner-property/form/OwnerPropertyEnergyField.tsx (το ΠΕΑ)
 * @module hooks/owner-property/useListingFormDossier
 *
 * 🔑 **Εξήχθη επειδή το χρειάζονται ΔΥΟ**: φωτογραφίες και ΠΕΑ γεννούν τον **ίδιο** φάκελο — με το ίδιο όνομα και
 *   το ίδιο είδος, αλλιώς όποιο ανέβασμα προλάβει πρώτο θα αποφάσιζε άλλο όνομα φακέλου.
 */

import { useFormContext } from 'react-hook-form';

import { normalizePropertyType } from '@/constants/property-type-aliases';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { hasDraftIdentity } from '@/lib/forms/draft-identity';
import type { OwnerPropertyFormValues } from '@/lib/owner-property/owner-property-form-values';
import { propertyDossierLabelFrom } from '@/types/property-dossier';

import type { FormDossier } from './usePropertyDossierBirth';

const K = 'property-market:offer.media';

/**
 * Ο φάκελος της φόρμας — `null` χωρίς ταυτότητα (ανώνυμος: δεν υπάρχει κάτοχος για να γεννηθεί).
 *
 * 🔴 **ΤΟ ΟΝΟΜΑ ΤΟΥ ΦΑΚΕΛΟΥ ΕΙΝΑΙ ΣΤΟΙΧΕΙΟ ΔΕΔΟΜΕΝΩΝ** (N.11): το «Ακίνητο χωρίς όνομα» **γράφεται στον φάκελο** και ο
 * άνθρωπος το βλέπει στο «Οι φάκελοί μου» — δεν είναι ετικέτα οθόνης. Άρα ζει στο locale (**ο πελάτης** ξέρει τη
 * γλώσσα του), ποτέ στον διακομιστή: το {@link propertyDossierLabelFrom} το γράφει ρητά ότι «εδώ δεν επινοείται κείμενο».
 * ⚠️ Ξαναχτίζεται σε κάθε πληκτρολόγηση· η γέννηση διαβάζει **την τελευταία** όψη (getter).
 * 🔑 **Δεν παγώνει** (ADR-866 §2.11.8 · σχήμα Google Docs): ο φάκελος ακολουθεί τον τίτλο της αγγελίας, **μέχρι** να
 * τον μετονομάσει ο άνθρωπος.
 */
export function useListingFormDossier(
  authorUserId: string | null,
  dossierId: string,
  dossierExists: boolean,
): FormDossier | null {
  const { t } = useTranslation(['property-market']);
  const form = useFormContext<OwnerPropertyFormValues>();
  const titled = propertyDossierLabelFrom(form.watch('title'));
  if (!hasDraftIdentity(authorUserId)) return null;
  return {
    id: dossierId,
    userId: authorUserId,
    label: titled || t(`${K}.dossier.untitled`),
    // ADR-866 §2.11.8 — και τα δύο ακολουθούν τον τίτλο της αγγελίας· μόνο ο άνθρωπος «παγώνει» το όνομα.
    labelSource: titled === '' ? 'placeholder' : 'listing',
    // 🔑 **Αντιγραφή, όχι μετάφραση** (§2.11.2 Δ7): ο φάκελος κρατά το **ίδιο** λεξιλόγιο είδους με την αγγελία.
    type: normalizePropertyType(form.watch('type')),
    existsOnServer: dossierExists,
  };
}
