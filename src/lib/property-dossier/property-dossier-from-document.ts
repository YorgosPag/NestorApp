/**
 * @fileoverview **ΤΟ ΣΥΝΟΡΟ ΑΝΑΓΝΩΣΗΣ ΤΟΥ ΦΑΚΕΛΟΥ** — έγγραφο Firestore → `PropertyDossier`, ή `null`.
 * @related ADR-866 Φ1.1 · ADR-839 / ADR-842 §7.6.12 (σύνορα ανάγνωσης) · CHECK 3.74
 * @module lib/property-dossier/property-dossier-from-document
 *
 * 🔑 **Κάθε ανάγνωση αποθηκευμένου φακέλου περνά από εδώ** — ο γραφέας διακομιστή σήμερα (επανάληψη
 * γέννησης, §2.8.7 Δ4), ο ζωντανός αναγνώστης της οθόνης αύριο (Φ1.2, `useOwnedDocuments.fromDocument`).
 * Το CHECK 3.74 απαγορεύει ωμό `as PropertyDossier` οπουδήποτε αλλού.
 *
 * ⚠️ **Πεδίο προς πεδίο, ΚΑΝΕΝΑΣ ισχυρισμός τύπου.** Τον φάκελο τον γράφει **μόνο** ο διακομιστής, άρα
 * κάθε αποθηκευμένο έγγραφο είναι σήμερα πλήρες — και γι' αυτό η απάντηση σε έγγραφο που **δεν** είναι
 * φάκελος (λείπει κάτοχος, άγνωστος κύκλος ζωής) είναι `null`, όχι «ελλιπής φάκελος». Όταν ο φάκελος
 * αποκτήσει πεδία που προστίθενται μετά τη γέννηση (Φ1.3: διεύθυνση), η **απουσία** τους θα έχει
 * δηλωμένη ουδέτερη τιμή εδώ — ποτέ εφευρημένη στον αναγνώστη.
 *
 * ⚠️ **Η ταυτότητα έρχεται από έξω και νικά**: το `id` του εγγράφου είναι η αυθεντία, όχι ένα `id`
 * γραμμένο στο περιεχόμενο (ίδιο συμβόλαιο με `readStoredDemand`).
 *
 * **Layering**: leaf — καθαρή συνάρτηση, κανένα Firestore SDK.
 */

import { PROPERTY_TYPES, type PropertyTypeCanonical } from '@/constants/property-types';
import {
  PROPERTY_DOSSIER_LIFECYCLES,
  isPropertyDossierLabelSource,
  type PropertyDossier,
  type PropertyDossierLifecycle,
  type PropertyDossierOrigin,
} from '@/types/property-dossier';
import { fileDeliverySummaryOf, protocolSummaryOf } from '@/lib/property-handover/property-handover-from-document';
import { PROPERTY_HANDOVER_LIFECYCLES, type PropertyHandoverLifecycle } from '@/types/property-handover';

const nonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '';

const isLifecycle = (value: unknown): value is PropertyDossierLifecycle =>
  (PROPERTY_DOSSIER_LIFECYCLES as readonly unknown[]).includes(value);

const isPropertyType = (value: unknown): value is PropertyTypeCanonical =>
  (PROPERTY_TYPES as readonly unknown[]).includes(value);

const isHandoverLifecycle = (value: unknown): value is PropertyHandoverLifecycle =>
  (PROPERTY_HANDOVER_LIFECYCLES as readonly unknown[]).includes(value);

/**
 * Η προέλευση (ADR-916 Φ-Β). ⚠️ Αδιάβαστη ⇒ `null` («τον γέννησε ο άνθρωπος») — ο φάκελος **δεν** εξαφανίζεται επειδή
 * χάλασε ένα πεδίο ιστορικού· απλώς δεν δείχνει σήμα κατασκευάστριας. Γράφεται **μόνο** από τον διακομιστή.
 */
function originOf(raw: unknown): PropertyDossierOrigin | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const origin = raw as Record<string, unknown>;
  const { kind, handoverId, issuerCompanyId, acceptedAt, handoverLifecycle } = origin;
  if (kind !== 'handover' || !nonEmptyString(handoverId) || !nonEmptyString(issuerCompanyId)) return null;
  if (!nonEmptyString(acceptedAt) || !isHandoverLifecycle(handoverLifecycle)) return null;
  const issuerName = nonEmptyString(origin.issuerName) ? origin.issuerName : null;
  return {
    kind, handoverId, issuerCompanyId, issuerName, acceptedAt, handoverLifecycle,
    // Φ-Γ1 — οι φάκελοι της Φ-Β δεν τα έχουν: απουσία = η δηλωμένη ουδέτερη τιμή, ποτέ εφεύρεση.
    fileDelivery: fileDeliverySummaryOf(origin.fileDelivery),
    protocol: protocolSummaryOf(origin.protocol),
    appurtenanceOf: nonEmptyString(origin.appurtenanceOf) ? origin.appurtenanceOf : null,
  };
}


/**
 * **Διαβάζει ένα αποθηκευμένο έγγραφο ως φάκελο.** `null` ⇒ «αυτό δεν είναι φάκελος».
 *
 * ⚠️ Άγνωστο `type` διαβάζεται `null` («δεν είναι γνωστό»), **όχι** άρνηση: το λεξιλόγιο των ειδών
 * μπορεί να στενέψει στο μέλλον (όπως στο ADR-777 §8.32), και ο φάκελος του ανθρώπου δεν πρέπει να
 * εξαφανιστεί επειδή άλλαξε ένας κατάλογος.
 */
export function propertyDossierFromDocument(raw: unknown, id: string): PropertyDossier | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const stored = raw as Record<string, unknown>;

  const { userId, label, lifecycle, createdAt, updatedAt } = stored;
  if (!nonEmptyString(userId) || !nonEmptyString(label) || !isLifecycle(lifecycle)) return null;
  if (!nonEmptyString(createdAt) || !nonEmptyString(updatedAt)) return null;

  return {
    id,
    userId,
    label,
    // Απόν (φάκελος πριν το ADR-866 §2.11.8) ⇒ `human`: η ασφαλής προεπιλογή — ποτέ αντικατάσταση ονόματος ανθρώπου.
    labelSource: isPropertyDossierLabelSource(stored.labelSource) ? stored.labelSource : 'human',
    type: isPropertyType(stored.type) ? stored.type : null,
    lifecycle,
    origin: originOf(stored.origin),
    // Απόν (φάκελος πριν το ADR-866 §2.13.2) ή χαλασμένο ⇒ `null` = αυτόματο εξώφυλλο.
    coverFileId: nonEmptyString(stored.coverFileId) ? stored.coverFileId : null,
    createdAt,
    updatedAt,
  };
}
