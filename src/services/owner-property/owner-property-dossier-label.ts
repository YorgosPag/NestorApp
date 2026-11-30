/**
 * @fileoverview **Ο ΦΑΚΕΛΟΣ ΑΚΟΛΟΥΘΕΙ ΤΟΝ ΤΙΤΛΟ ΤΗΣ ΑΓΓΕΛΙΑΣ** — ως συνοδός της συναλλαγής της αγγελίας (ADR-866 §2.11.8).
 * @related services/property-dossier/property-dossier-write.service (`stageDossierLabelFromListing` — ο ΕΝΑΣ γραφέας) ·
 *   services/owner-property/owner-property-amendment (`companion`) · types/property-dossier (`applyListingTitle`)
 * @module services/owner-property/owner-property-dossier-label
 *
 * 🔑 Σχήμα Google Docs: το όνομα που **δεν** έδωσε άνθρωπος ακολουθεί το περιεχόμενο· όταν ο άνθρωπος μετονομάσει τον
 * φάκελο, **κερδίζει** — ο τίτλος της αγγελίας δεν τον αγγίζει ξανά. Η κρίση ζει στον τύπο, η εγγραφή στον γραφέα του
 * φακέλου· εδώ μόνο η **σύνδεση**: «άλλαξε ο τίτλος και η αγγελία δηλώνει φάκελο».
 */

import 'server-only';

import type { Firestore as AdminFirestore } from 'firebase-admin/firestore';

import { recordPropertyDossierWrite } from '@/services/property-dossier/property-dossier-audit';
import { stageDossierLabelFromListing } from '@/services/property-dossier/property-dossier-write.service';
import type { OwnerPropertyAmendmentInput } from '@/services/owner-property/owner-property-amendment';

/**
 * Ο συνοδός για το `amendOwnerProperty`. `null` εγγραφή όταν δεν άλλαξε ο τίτλος, όταν δεν υπάρχει φάκελος ή όταν τον
 * ονόμασε άνθρωπος. Το ίχνος (`updated`) γράφεται **μετά** το commit, από όποιον έκανε την αλλαγή τίτλου.
 */
export function dossierLabelCompanion(
  adminDb: AdminFirestore,
  performedBy: string,
): NonNullable<OwnerPropertyAmendmentInput['companion']> {
  return async (tx, before, after, at) => {
    const dossierId = after.dossierId;
    if (dossierId === undefined || before.title === after.title) return null;
    const staged = await stageDossierLabelFromListing(
      tx,
      adminDb,
      { dossierId, userId: after.authorUserId },
      after.title,
      at,
    );
    if (staged === null) return null;
    return () => recordPropertyDossierWrite(staged.after, { performedBy, before: staged.before });
  };
}
