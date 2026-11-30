/**
 * @module services/ownership/ownership-verification-record
 * @description Ό,τι **φεύγει** από μια επαλήθευση κατοχής (ADR-900 §3.8): η προβολή προς τον ιδιοκτήτη και το ίχνος.
 *
 * 🔒 Η προβολή είναι **κλειστό σχήμα**: κανένα HMAC ΑΦΜ, κανένα όνομα δικαιούχου, καμία σφραγίδα — ο
 * ιδιοκτήτης μαθαίνει **κατάσταση και λόγους**, όχι τι διαβάσαμε για τρίτους (συνιδιοκτήτες).
 */

import 'server-only';

import type { Firestore as AdminFirestore } from 'firebase-admin/firestore';

import { COLLECTIONS } from '@/config/firestore-collections';
import { EntityAuditService } from '@/services/entity-audit.service';
import type {
  OwnershipVerification,
  OwnershipVerificationStatus,
  OwnershipVerificationView,
} from '@/types/ownership-verification';

/** Το όνομα του αρχείου από το έγγραφό του — `null` όταν λείπει ή δεν είναι κείμενο. */
export function evidenceDisplayNameOf(fileData: Readonly<Record<string, unknown>> | undefined): string | null {
  const name = fileData?.displayName;
  return typeof name === 'string' && name.trim() !== '' ? name : null;
}

/**
 * Η προβολή, με το **όνομα** του ΠΚΑ όπως το έδωσε ο καλών (ADR-900 §3.8.2). Ο καλών που έχει ήδη το έγγραφο του
 * αρχείου (η υποβολή) δεν το ξαναδιαβάζει· οι άλλοι περνούν από το {@link readVerificationView}.
 */
export function viewOfVerification(record: OwnershipVerification, evidenceName: string | null): OwnershipVerificationView {
  return {
    id: record.id,
    status: record.status,
    reasons: record.reasons,
    kaek: record.kaek,
    createdAt: record.createdAt,
    decidedAt: record.decidedAt,
    revocationReason: record.revocationReason ?? null,
    evidence: { fileId: record.evidence.fileId, displayName: evidenceName },
  };
}

/**
 * Η προβολή με **φρέσκο** όνομα αρχείου — μία ανάγνωση του `files_personal/{fileId}`. 🔒 Το αρχείο είναι του
 * **ίδιου** ανθρώπου (το έκρινε το `judgePkaFile` στην υποβολή)· το όνομα δεν φεύγει ποτέ προς τρίτο.
 */
export async function readVerificationView(db: AdminFirestore, record: OwnershipVerification): Promise<OwnershipVerificationView> {
  const snap = await db.collection(COLLECTIONS.FILES_PERSONAL).doc(record.evidence.fileId).get();
  return viewOfVerification(record, evidenceDisplayNameOf(snap.data()));
}

/**
 * Ίχνος στο **προσωπικό** βιβλίο του ιδιοκτήτη (ADR-864 Φ1β), πάνω στην αγγελία: η απόδειξη κατοχής
 * είναι γεγονός **της αγγελίας** για τον κάτοχό της. Fire-and-forget **με** log μέσα στην υπηρεσία
 * ίχνους — η επαλήθευση έχει ήδη γραφτεί, και αποτυχία ίχνους δεν την αναιρεί.
 */
export async function recordVerificationAudit(
  record: OwnershipVerification,
  previous: OwnershipVerificationStatus | null,
): Promise<void> {
  await EntityAuditService.recordChange({
    entityType: 'owner_property',
    entityId: record.ownerPropertyId,
    entityName: null,
    action: 'status_changed',
    changes: [{ field: 'ownershipVerification', oldValue: previous, newValue: record.status }],
    performedBy: record.decidedBy ?? record.uid,
    performedByName: null,
    userId: record.uid,
  });
}
