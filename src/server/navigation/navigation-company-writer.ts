/**
 * @fileoverview **Ο ΕΝΑΣ γραφέας του `navigation_companies`** — ADR-801 §2.22 (ADR-356 · CHECK 3.120).
 * @module server/navigation/navigation-company-writer
 *
 * Η καρφίτσα πλοήγησης ανήκει σε **έναν** κατάλογο: της πλατφόρμας ή ενός χώρου. Ποιος από τους δύο **δεν** το
 * αποφασίζει ο καλών ούτε ο ρόλος του αναγνώστη: το αποφασίζει ο κριτής εμβέλειας (`resolveSuperAdminProjectScope`).
 *   - `super-admin-global` (super admin χωρίς ονομασμένη εταιρεία) ⇒ **πλατφόρμα**.
 *   - οτιδήποτε άλλο ⇒ **ο χώρος** του `filterCompanyId`.
 *
 * 🔴 ΓΙΑΤΙ ΥΠΑΡΧΕΙ (μετρημένο 2026-12-06): έξι γραφείς χωρίς κοινό σημείο, και δύο διαρροές μεταξύ μισθωτών:
 *   (δ) η διαγραφή έσβηνε `contactId == X` σε **ΟΛΟΥΣ** τους χώρους — ένας company_admin έσβηνε καρφίτσα άλλου·
 *   (ε) ο έλεγχος διπλότυπου ήταν καθολικός — αν ο Α είχε καρφιτσώσει την επαφή, ο Β έπαιρνε «υπάρχει» για πάντα.
 *   Εδώ και οι δύο κρίνονται **μέσα στην εμβέλεια**. Οι κανόνες (`write: if false`) κλείνουν τον πελάτη, ΟΧΙ το Admin
 *   SDK: γι' αυτό η πύλη CHECK 3.120 φυλά ότι κανείς άλλος δεν αγγίζει τη συλλογή.
 *
 * Ιδεμποτία (N.7.2 #3): έλεγχος + εγγραφή σε **μία** συναλλαγή. Το ερώτημα είναι το ίδιο σχήμα με πριν
 * (`contactId ==`) και η εμβέλεια κρίνεται στη μνήμη ⇒ κανένας νέος δείκτης. Ίχνος (`logAuditEvent`) και στις δύο
 * πράξεις, **μετά** το commit.
 */

import 'server-only';

import { FieldValue } from 'firebase-admin/firestore';
import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { COLLECTIONS } from '@/config/firestore-collections';
import { FIELDS } from '@/config/firestore-field-constants';
import { generateNavigationId } from '@/services/enterprise-id.service';
import { resolveSuperAdminProjectScope } from '@/lib/auth/super-admin-scope';
import { logAuditEvent } from '@/lib/auth/audit';
import type { AuthContext } from '@/lib/auth/types';
import {
  navigationScopeFields,
  sameNavigationScope,
  storedNavigationScope,
  type NavigationCompanyScope,
  type NavigationCompanySource,
  type StoredNavigationCompanyFields,
} from '@/lib/navigation/navigation-company-scope';

export type AddNavigationCompanyResult =
  | { readonly status: 'added'; readonly id: string }
  | { readonly status: 'exists'; readonly id: string };

export interface RemoveNavigationCompanyResult {
  readonly removed: number;
}

/** **Ποιανού κατάλογο αγγίζει αυτό το αίτημα** — η μόνη απόφαση εμβέλειας του γραφέα. */
export function navigationScopeOf(ctx: AuthContext): NavigationCompanyScope {
  const scope = resolveSuperAdminProjectScope(ctx);
  if (scope.mode === 'super-admin-global') return { kind: 'platform' };
  if (!scope.filterCompanyId) {
    throw new Error('navigation_companies: request without workspace — no pin without an owner');
  }
  return { kind: 'tenant', companyId: scope.filterCompanyId };
}

/** Οι καρφίτσες της επαφής, μέσα στη συναλλαγή — μόνο όσες ανήκουν στον ΙΔΙΟ κατάλογο. */
async function pinsInScope(
  tx: FirebaseFirestore.Transaction,
  db: FirebaseFirestore.Firestore,
  contactId: string,
  scope: NavigationCompanyScope,
): Promise<FirebaseFirestore.QueryDocumentSnapshot[]> {
  const snapshot = await tx.get(db.collection(COLLECTIONS.NAVIGATION).where(FIELDS.CONTACT_ID, '==', contactId));
  return snapshot.docs.filter((doc) =>
    sameNavigationScope(storedNavigationScope(doc.data() as StoredNavigationCompanyFields), scope));
}

/**
 * Καρφιτσώνει την επαφή στον κατάλογο του αιτήματος. Ιδεμποτικό: αν υπάρχει ήδη **στον ίδιο** κατάλογο, δεν γράφει.
 * Καρφίτσα της ίδιας επαφής σε **άλλο** χώρο δεν μετράει ως διπλότυπο (εύρημα ε).
 */
export async function addNavigationCompany(
  ctx: AuthContext,
  contactId: string,
  source: NavigationCompanySource = 'manual',
): Promise<AddNavigationCompanyResult> {
  const scope = navigationScopeOf(ctx);
  const db = getAdminFirestore();
  const result = await db.runTransaction(async (tx): Promise<AddNavigationCompanyResult> => {
    const [existing] = await pinsInScope(tx, db, contactId, scope);
    if (existing) return { status: 'exists', id: existing.id };
    const id = generateNavigationId();
    tx.create(db.collection(COLLECTIONS.NAVIGATION).doc(id), {
      contactId,
      ...navigationScopeFields(scope),
      addedAt: FieldValue.serverTimestamp(),
      addedBy: ctx.uid,
      source,
    });
    return { status: 'added', id };
  });
  if (result.status === 'added') {
    await logAuditEvent(ctx, 'data_created', contactId, 'api', {
      newValue: { type: 'status', value: { entity: 'navigation_company', id: result.id, scope: scope.kind, source } },
      metadata: { reason: 'Company added to navigation' },
    });
  }
  return result;
}

/** Ξεκαρφιτσώνει την επαφή **μόνο** από τον κατάλογο του αιτήματος (εύρημα δ). */
export async function removeNavigationCompany(ctx: AuthContext, contactId: string): Promise<RemoveNavigationCompanyResult> {
  const scope = navigationScopeOf(ctx);
  const db = getAdminFirestore();
  const removed = await db.runTransaction(async (tx) => {
    const pins = await pinsInScope(tx, db, contactId, scope);
    for (const pin of pins) tx.delete(pin.ref);
    return pins.length;
  });
  if (removed > 0) {
    await logAuditEvent(ctx, 'data_deleted', contactId, 'api', {
      newValue: { type: 'status', value: { entity: 'navigation_company', docsRemoved: removed, scope: scope.kind } },
      metadata: { reason: 'Company removed from navigation' },
    });
  }
  return { removed };
}
