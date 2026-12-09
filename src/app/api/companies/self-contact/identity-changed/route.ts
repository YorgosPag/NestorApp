/**
 * POST /api/companies/self-contact/identity-changed — **οι συνέπειες μιας αλλαγής στην ταυτότητα της επιχείρησης**
 *
 * 🔑 ADR-964: επωνυμία, ΓΕΜΗ και έδρα ζουν **μόνο** στην επαφή της εταιρείας. Ό,τι **παράγεται** από αυτά —
 * `companies/{id}.name` (κρυφή μνήμη ονόματος), νομική ταυτότητα της βιτρίνας, όνομα στις δημόσιες αγγελίες,
 * αντίγραφο ΓΕΜΗ — ανανεώνεται εδώ, αφού η φόρμα επαφής αποθηκεύσει. Πριν από το ADR-964 το κατείχε η
 * αποθήκευση της Ρύθμισης Επιχείρησης.
 *
 * - **Ιδεμποτής, από την τρέχουσα κατάσταση**: δεν εμπιστεύεται «τι άλλαξε» από τον πελάτη· ξαναδιαβάζει την
 *   ταυτότητα και επισκευάζει **μόνο** ό,τι διαφέρει (`propagateCompanyRename` · `reconcileRegistryCopyWithIdentity`).
 *   Δεύτερη κλήση = καμία γραφή.
 * - **Μόνο για την επαφή του χώρου**: άλλη επαφή ⇒ `{ applied: false }`, καμία πράξη.
 * - Η σειρά είναι απόφαση: πρώτα το αντίγραφο ΓΕΜΗ (ώστε η βιτρίνα να κρίνει με το σωστό), μετά όνομα/βιτρίνα/αγγελίες.
 *
 * @module api/companies/self-contact/identity-changed
 * @enterprise ADR-964 · ADR-951 · ADR-841 §7 Α23 · ADR-603 (route factory)
 */

import 'server-only';

import { z } from 'zod';

import { defineRoute, ok } from '@/lib/api/define-route';
import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { readCompanyProfileRecord } from '@/server/company/company-profile-record.server';
import { propagateCompanyRename } from '@/services/company/company-rename.service';
import { reconcileRegistryCopyWithIdentity } from '@/services/company-registry/company-registry-retention.service';

const IdentityChangedSchema = z.object({
  contactId: z.string().min(1).max(200),
});

export const POST = defineRoute({
  rateLimit: 'standard',
  fallbackError: 'Failed to apply company identity change',
  schema: IdentityChangedSchema,
  auth: {
    idempotency: {
      mode: 'natural',
      why: 'επισκευάζει μόνο ό,τι διαφέρει από την τρέχουσα ταυτότητα — η επανάληψη δεν βρίσκει τίποτα να γράψει',
    },
  },
  handler: async ({ auth, body }) => {
    const adminDb = getAdminFirestore();
    const record = await readCompanyProfileRecord(adminDb, auth.companyId);
    if (record.selfContactId !== body.contactId) return ok({ applied: false });

    const registryCopy = await reconcileRegistryCopyWithIdentity(adminDb, auth.companyId, auth.uid);
    const rename = await propagateCompanyRename(adminDb, auth.companyId, auth.uid);
    return ok({ applied: true, registryCopy, renamed: rename.wasRepaired });
  },
});
