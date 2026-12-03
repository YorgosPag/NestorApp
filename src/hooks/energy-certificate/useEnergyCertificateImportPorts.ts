'use client';

/**
 * @fileoverview **Πού ανεβαίνει το ΠΕΑ, ανά κάτοχο** (ADR-777 §8.96) — οι δύο θύρες του `useEnergyCertificateImport`.
 * @related `config/upload-entry-points/energy-certificate-slot.ts` (ο τύπος εγγράφου, από τον κατάλογο) ·
 *   `features/properties-sidebar/components/property-files-tab.tsx` (η καρτέλα «Έγγραφα» του γραφείου) ·
 *   `hooks/owner-property/useOwnershipVerification.ts` (ίδιος αγωγός για τον φάκελο του ιδιώτη) ·
 *   `hooks/owner-property/usePropertyDossierBirth.ts` (η γέννηση του φακέλου, κοινή με τις φωτογραφίες)
 * @module hooks/energy-certificate/useEnergyCertificateImportPorts
 *
 * 🔑 **Ίδια ταυτότητα με την καρτέλα «Έγγραφα»**: ίδιος κάτοχος, ίδιο δοχείο, ίδιος τύπος εγγράφου ⇒ το αρχείο
 * εμφανίζεται εκεί χωρίς αντίγραφο, και ο server το αναγνωρίζει ως «δικό σου, αυτού του ακινήτου».
 * 🔑 `null` = δεν υπάρχει πού να ανέβει (ακίνητο γραφείου που δεν σώθηκε ακόμη · χωρίς σύνδεση) ⇒ η οθόνη δεν
 * δείχνει κουμπί, αντί να δείξει κουμπί που αποτυγχάνει. ⚠️ Ο **φάκελος** του ιδιώτη δεν χρειάζεται αποθηκευμένη
 * αγγελία: γεννιέται με το πρώτο ανέβασμα — άρα η εισαγωγή δουλεύει **και κατά τη δημιουργία** (ADR-777 §8.94.11).
 */

import { useMemo } from 'react';

import { useAuth } from '@/auth/hooks/useAuth';
import { usePropertyDossierBirth, type FormDossier } from '@/hooks/owner-property/usePropertyDossierBirth';
import { API_ROUTES, ENTITY_TYPES } from '@/config/domain-constants';
import { energyCertificateSlot } from '@/config/upload-entry-points/energy-certificate-slot';
import { useCompanyId } from '@/hooks/useCompanyId';
import { isPersistedPropertyId } from '@/lib/properties/unsaved-property';
import { validateCustodyUploadAuth } from '@/services/filesystem/file-mutation-gateway';
import { uploadEntityFile } from '@/services/filesystem/upload-entity-file';
import type { FileCustody } from '@/lib/files/file-custody';
import type { EntityType } from '@/config/domain-constants';
import type {
  EnergyCertificateImportPort,
  EnergyCertificateImportSubject,
} from '@/lib/energy-certificate/pea-import-outcome';

interface UploadTarget {
  readonly custody: FileCustody;
  readonly entityType: EntityType;
  readonly entityId: string;
  readonly entityLabel?: string;
  readonly createdBy: string;
}

/**
 * Ο ΕΝΑΣ τρόπος ανεβάσματος ΠΕΑ: κανονικός αγωγός, τύπος εγγράφου από τον κατάλογο.
 *
 * @param targetOf διαβάζεται **τη στιγμή του ανεβάσματος** (το όνομα του φακέλου ακολουθεί τον τίτλο που γράφεται)
 * @param prepare ό,τι πρέπει να υπάρχει πριν ανέβει το αρχείο (ο φάκελος)· `false` ⇒ αποτυχία με όνομα
 */
function uploaderOf(
  targetOf: () => UploadTarget,
  prepare?: () => Promise<boolean>,
): ((file: File) => Promise<string>) | null {
  const slot = energyCertificateSlot();
  if (slot === null) return null;
  return async (file: File) => {
    const target = targetOf();
    await validateCustodyUploadAuth(target.custody);
    if (prepare !== undefined && !(await prepare())) throw new Error('DOSSIER_BIRTH_FAILED');
    const { fileId } = await uploadEntityFile({ ...target, ...slot }, file);
    return fileId;
  };
}

/** Ακίνητο του γραφείου → «Έγγραφα» της καρτέλας του (εταιρεία της συνεδρίας, `property`). */
export function useCompanyPropertyImportPort(
  property: { readonly id?: string; readonly name?: string } | null,
): EnergyCertificateImportPort | null {
  const { user } = useAuth();
  const companyId = useCompanyId()?.companyId ?? null;
  const propertyId = property?.id ?? null;
  const label = property?.name;
  return useMemo(() => {
    if (!isPersistedPropertyId(propertyId) || user === null || companyId === null) return null;
    const uid = user.uid;
    const upload = uploaderOf(() => ({
      custody: { companyId },
      entityType: ENTITY_TYPES.PROPERTY,
      entityId: propertyId,
      entityLabel: label,
      createdBy: uid,
    }));
    return upload === null ? null : { upload, endpoint: API_ROUTES.PROPERTIES.ENERGY_CERTIFICATE_IMPORT(propertyId) };
  }, [propertyId, label, user, companyId]);
}

/**
 * **Η θύρα του ιδιώτη** (ADR-777 §8.94.11): ο **φάκελος** του ακινήτου (`property_dossier`, ιδιωτικός χώρος του
 * κατόχου) — κατά τη δημιουργία **και** την επεξεργασία, με **μία** διαδρομή. Ο φάκελος γεννιέται, αν χρειαστεί, από
 * το ΙΔΙΟ σημείο με τις φωτογραφίες (`usePropertyDossierBirth`) — ίδιο όνομα, ίδιο είδος, ιδεμπότητη γέννηση.
 *
 * @param subject το ΠΕΑ και το εμβαδόν **της φόρμας**, διαβασμένα τη στιγμή της ανάγνωσης (σταθερή αναφορά)
 */
export function usePropertyDossierImportPort(
  dossier: FormDossier,
  subject: () => EnergyCertificateImportSubject,
): EnergyCertificateImportPort | null {
  const birth = usePropertyDossierBirth(dossier);
  const { id, userId } = dossier;
  return useMemo(() => {
    const upload = uploaderOf(
      () => ({
        custody: { userId },
        entityType: ENTITY_TYPES.PROPERTY_DOSSIER,
        entityId: id,
        entityLabel: birth.current().label,
        createdBy: userId,
      }),
      birth.ensure,
    );
    return upload === null
      ? null
      : { upload, endpoint: API_ROUTES.PROPERTY_DOSSIERS.ENERGY_CERTIFICATE_IMPORT(id), subject };
  }, [id, userId, birth, subject]);
}
