/**
 * «Τα παιδιά ΕΝΟΣ γονέα, στην εμβέλεια του καλούντος»: ο **ένας** κατασκευαστής ερωτήματος
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * ΓΙΑΤΙ ΥΠΑΡΧΕΙ (N.18 · CHECK 3.28 · ADR-702 §10.6)
 * ─────────────────────────────────────────────────────────────────────────────
 * Οι διαδρομές δεδομένων έργου (`projects/[projectId]/customers` ·
 * `projects/structure/[projectId]`) έγραφαν την ίδια τριάδα, δύο φορές η καθεμία
 * (κτίρια ανά έργο · ακίνητα ανά κτίριο):
 *
 * ```ts
 * let q = getAdminFirestore().collection(X).where(PARENT, '==', id);
 * if (filterCompanyId) q = scopeQueryToCompany(q, filterCompanyId);
 * ```
 *
 * Το «αν» της εμβέλειας το αποφασίζει **μόνο** το `resolveSuperAdminProjectScope`
 * (ADR-356)· εδώ ζει **μόνο** η εφαρμογή του, ώστε το φίλτρο να μη γράφεται ξανά
 * με το χέρι σε κάθε καλούντα (εκεί ακριβώς ξεχνιέται).
 *
 * @module app/api/projects/_shared/project-scoped-children
 * @see ADR-702 §10.6 · ADR-356
 */

import 'server-only';

import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { scopeQueryToCompany } from '@/lib/firestore/tenant-scoped-query';
import type { SuperAdminProjectScope } from '@/lib/auth/super-admin-scope';

/**
 * Ερώτημα στα έγγραφα της `collectionPath` με `parentField == parentValue`,
 * περιορισμένο στην εταιρεία της εμβέλειας όταν η εμβέλεια ονομάζει μία.
 *
 * @param collectionPath Όνομα συλλογής, από το `COLLECTIONS`
 * @param parentField    Πεδίο γονέα, από το `FIELDS`
 * @param parentValue    Ταυτότητα γονέα (ήδη κανονικοποιημένη από τον καλούντα)
 * @param scope          Η εμβέλεια από το `resolveSuperAdminProjectScope(ctx)`
 */
export function projectScopedChildren(
  collectionPath: string,
  parentField: string,
  parentValue: string | number,
  scope: Pick<SuperAdminProjectScope, 'filterCompanyId'>,
): FirebaseFirestore.Query {
  const query = getAdminFirestore().collection(collectionPath).where(parentField, '==', parentValue);
  return scope.filterCompanyId ? scopeQueryToCompany(query, scope.filterCompanyId) : query;
}
