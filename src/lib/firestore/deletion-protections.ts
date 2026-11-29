/**
 * **Προστασίες απόσυρσης** — δεσμοί ΑΛΛΩΝ εγγράφων που κάνουν μια οντότητα αδιάγραπτη (ADR-951 Β3).
 *
 * Το μητρώο (`DELETION_REGISTRY[…].protections`) δηλώνει **ποια** προστασία ισχύει και το μήνυμα· εδώ ζει **η ΜΙΑ**
 * αξιολόγηση και ο χάρτης «είδος → κριτής». Τη ρωτούν και οι τρεις πόρτες απόσυρσης: κάδος (`softDelete`),
 * αρχειοθέτηση (`archive`), οριστική διαγραφή (`checkDeletionDependencies`).
 *
 * Ο χάρτης είναι `Record` πάνω στο κλειστό σύνολο ειδών ⇒ νέο είδος χωρίς κριτή δεν μεταγλωττίζεται.
 *
 * @module lib/firestore/deletion-protections
 */

import 'server-only';

import {
  DELETION_REGISTRY,
  type DeletionProtectionKind,
  type EntityType,
} from '@/config/deletion-registry';
import { ApiError } from '@/lib/api/api-error-types';
import { isWorkspaceSelfContactStored } from '@/server/company/self-contact-guard.server';

type ProtectionJudge = (
  db: FirebaseFirestore.Firestore,
  entityId: string,
  entityData: FirebaseFirestore.DocumentData | undefined,
) => Promise<boolean>;

const PROTECTION_JUDGES: Record<DeletionProtectionKind, ProtectionJudge> = {
  'workspace-self-contact': isWorkspaceSelfContactStored,
};

/** Έχει η οντότητα δηλωμένες προστασίες; (για να μη διαβάζεται έγγραφο χωρίς λόγο) */
export function hasDeletionProtections(entityType: EntityType): boolean {
  return (DELETION_REGISTRY[entityType].protections?.length ?? 0) > 0;
}

/** Το μήνυμα της πρώτης προστασίας που ισχύει, ή `null`. Τα δεδομένα είναι του ήδη διαβασμένου εγγράφου. */
export async function deletionProtectionMessage(
  db: FirebaseFirestore.Firestore,
  entityType: EntityType,
  entityId: string,
  entityData: FirebaseFirestore.DocumentData | undefined,
): Promise<string | null> {
  for (const protection of DELETION_REGISTRY[entityType].protections ?? []) {
    if (await PROTECTION_JUDGES[protection.kind](db, entityId, entityData)) return protection.message;
  }
  return null;
}

/**
 * Αρνείται την απόσυρση όταν ισχύει προστασία.
 *
 * @throws ApiError(409, 'DELETION_PROTECTED')
 */
export async function assertNotDeletionProtected(
  db: FirebaseFirestore.Firestore,
  entityType: EntityType,
  entityId: string,
  entityData: FirebaseFirestore.DocumentData | undefined,
): Promise<void> {
  const message = await deletionProtectionMessage(db, entityType, entityId, entityData);
  if (message !== null) throw new ApiError(409, message, 'DELETION_PROTECTED');
}
