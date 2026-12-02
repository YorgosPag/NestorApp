/**
 * @fileoverview `PUT /api/document-registry/issuance-assignments/owner-direct` — η απευθείας ανάθεση του ιδιώτη στον
 *   **δικό του** επαγγελματία (ADR-945 §8.4 Φ2β, Δ4β).
 * @related server/issuance-invitations/issuance-owner-direct.ts (η πράξη) ·
 *   lib/document-validity/issuance-owner-direct-request.ts (σύρμα · ο ΕΝΑΣ πίνακας αρνήσεων) ·
 *   services/document-registry/personal-issuance-subject.server.ts (ο ΕΝΑΣ κριτής υποκειμένου)
 *
 * PUT — `action`:
 *   - `assign` { propertyId, documentKind, expectedStage, professional: { name, email, phone }, qualification,
 *     registryNumber, note, requireAccessCode, sendReminders } ⇒ **μία** συναλλαγή: «οι επαγγελματίες μου» (upsert) →
 *     `propose` → σύνδεσμος §28 → `notify`· το email φεύγει μετά το commit. Απόκριση `{ outcome, stage, delivery, accessCode }`
 *     — ο κωδικός §29 **μία** φορά, για να τον πει ο ιδιώτης τηλεφωνικά.
 *   - `decide` { propertyId, documentKind, outcome: approved|rejected, quoteRevision, note } ⇒ η απόφαση του ιδιώτη για
 *     την προσφορά που **είδε** (§42 · §8.4 Φ3α)· μόνο από `quoted`, νεότερη αναθεώρηση ⇒ `409 TERMS_REFUSED`.
 *   - `cancel` { propertyId, documentKind, expectedStage } ⇒ κλείνει την ανοιχτή ανάθεση.
 *   CAS: το στάδιο που είδε ο άνθρωπος ⇒ αλλιώς `409 STALE`. Σύνορο ιδεμποτίας ADR-872 μέσα στο `withPersonalOrOrgAuth`
 *   (CHECK 3.92): η αυτόματη επανάληψη του πελάτη δεν στέλνει δεύτερο email.
 *
 * 🔑 Αποφασίζει **όποιος διαχειρίζεται τον χώρο του ακινήτου** (`mayAdminister(custodyOf(…))`, CHECK 3.56): ο ιδιώτης
 *   (προσωπικός χώρος) ή μέλος οργανισμού για ακίνητο **προσωπικής** θεματοφυλακής. Ακίνητο εταιρείας ⇒ `OFFICE_LEDGER`
 *   (εκεί ανατίθεται από το μητρώο, §27). Ξένο ακίνητο ≡ ανύπαρκτο (404, ποτέ 403 που θα επιβεβαίωνε ότι υπάρχει).
 */

import type { NextRequest } from 'next/server';

import { ApiError, apiSuccess } from '@/lib/api/ApiErrorHandler';
import { createForbiddenResponse } from '@/lib/auth/api-denial';
import { checkPermission } from '@/lib/auth/permissions';
import { listingActorOf, withPersonalOrOrgAuth, type ApiActor } from '@/lib/auth/personal-scope-middleware';
import type { PermissionId } from '@/lib/auth/types';
import {
  OWNER_DIRECT_ERROR_CODES,
  ownerDirectAssignmentBody,
  type OwnerDirectRefusal,
} from '@/lib/document-validity/issuance-owner-direct-request';
import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { withStandardRateLimit } from '@/lib/middleware/with-rate-limit';
import { safeParseBody } from '@/lib/validation/shared-schemas';
import { actOnOwnerDirectAssignment } from '@/server/issuance-invitations/issuance-owner-direct';

/** Το δικαίωμα του **οργανισμού** — ίδιο με το αίτημα προσφορών και την ανάθεση έκδοσης §27. */
const OWNER_DIRECT_PERMISSION: PermissionId = 'properties:properties:update';

function refused(refusal: OwnerDirectRefusal): ApiError {
  const [status, code] = OWNER_DIRECT_ERROR_CODES[refusal];
  return new ApiError(status, 'Owner direct assignment refused', code);
}

/** Ο ιδιώτης δεν έχει δικαιώματα εταιρείας: το «διαχειρίζεται;» τον έχει ήδη κρίνει ο κριτής υποκειμένου (`mayAdminister`). */
async function mayDecide(actor: ApiActor): Promise<boolean> {
  if (actor.scope === 'personal') return true;
  return (await checkPermission(actor.ctx, OWNER_DIRECT_PERMISSION)).granted;
}

async function ownerDirectHandler(request: NextRequest, actor: ApiActor) {
  if (!(await mayDecide(actor))) return createForbiddenResponse(OWNER_DIRECT_PERMISSION);
  const parsed = safeParseBody(ownerDirectAssignmentBody, await request.json());
  if (parsed.error) return parsed.error;
  const result = await actOnOwnerDirectAssignment(
    getAdminFirestore(),
    { ...listingActorOf(actor), name: actor.ctx.email },
    parsed.data,
    new Date(),
  );
  if (!result.ok) throw refused(result.refusal);
  return apiSuccess({ outcome: result.outcome, stage: result.stage, delivery: result.delivery, accessCode: result.accessCode });
}

export const PUT = withStandardRateLimit(withPersonalOrOrgAuth(ownerDirectHandler));
