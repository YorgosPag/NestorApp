import 'server-only';

/**
 * @fileoverview **«Είναι αυτή η επαφή ο χώρος;» — από τη βάση** (ADR-951 Β3).
 * @module server/company/self-contact-guard.server
 *
 * Ο φραγμός διαγραφής/αρχειοθέτησης ρωτά εδώ. Ο δεσμός ζει στο έγγραφο του **χώρου** της επαφής
 * (`companies/{companyId}`), άρα ο χώρος βγαίνει από το `companyId` **της επαφής** — όχι από τον καλούντα: ο
 * super admin διαγράφει και σε ξένο χώρο, και εκεί ο χώρος του αιτήματος είναι άλλος.
 *
 * 🔑 Βλάβη ανάγνωσης ⇒ ρίχνει (fail-closed): «δεν ξέρω αν είναι ο χώρος» δεν είναι άδεια διαγραφής.
 */

import { COLLECTIONS } from '@/config/firestore-collections';
import { isWorkspaceSelfContact, selfContactOf } from '@/lib/company/self-contact-ref';

export async function isWorkspaceSelfContactStored(
  db: FirebaseFirestore.Firestore,
  contactId: string,
  contactData: FirebaseFirestore.DocumentData | undefined,
): Promise<boolean> {
  const companyId: unknown = contactData?.companyId;
  if (typeof companyId !== 'string' || companyId.trim() === '') return false;

  const company = await db.collection(COLLECTIONS.COMPANIES).doc(companyId).get();
  return isWorkspaceSelfContact(contactId, selfContactOf(company.data()));
}
