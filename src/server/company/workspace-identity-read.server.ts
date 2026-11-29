import 'server-only';

/**
 * @fileoverview **Η ταυτότητα του χώρου για τις οθόνες επαφών** — ποια επαφή είναι ο χώρος, ποιο λογότυπο δείχνει και
 *   πώς λέγεται (ADR-951 §4.8).
 * @module server/company/workspace-identity-read.server
 *
 * 🔑 **Μία** ανάγνωση του `companies/{companyId}`, οι υπάρχοντες αναγνώστες σχήματος (`selfContactOf` · `brandLogoOf` ·
 *    `companyPublicNameOf`) — καμία δεύτερη ερμηνεία των πεδίων. Χωρίς έγγραφο ⇒ «καμία επαφή, κανένα λογότυπο, κανένα
 *    όνομα»: για μια οθόνη επαφών αυτό σημαίνει απλώς «καμία επαφή δεν είναι ο χώρος», ποτέ σφάλμα που ρίχνει τη λίστα.
 */

import { COLLECTIONS } from '@/config/firestore-collections';
import { brandLogoOf } from '@/lib/company/brand-logo-ref';
import { selfContactOf } from '@/lib/company/self-contact-ref';
import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { companyPublicNameOf } from '@/services/company/company-public-name.reader';
import type { WorkspaceIdentityResponse } from '@/types/company-self-contact';

export type WorkspaceIdentity = Omit<WorkspaceIdentityResponse, 'canEdit'>;

export async function readWorkspaceIdentity(companyId: string): Promise<WorkspaceIdentity> {
  const snapshot = await getAdminFirestore().collection(COLLECTIONS.COMPANIES).doc(companyId).get();
  const data = snapshot.exists ? snapshot.data() : undefined;
  return {
    companyId,
    displayName: companyPublicNameOf(data),
    selfContact: selfContactOf(data),
    brandLogo: brandLogoOf(data),
  };
}
