/**
 * @fileoverview **POST …/ownership-verification/withdraw** — ο ιδιοκτήτης **αποσύρει** την εκκρεμή αίτησή του (ADR-900
 * §3.8.2, σχήμα Google Business Profile «ακύρωση υποβολής»). Το ΠΚΑ αποδεσμεύεται, το ανέβασμα ανοίγει ξανά.
 * @related services/ownership/ownership-verification-revoke.service (`withdrawOwnershipVerification`) · CHECK 3.78 · 3.92
 *
 * 🔑 **Ρητό endpoint, όχι υπερφόρτωση του `DELETE`**: το `DELETE` είναι η αποδέσμευση μιας **επαληθευμένης**
 * κατοχής. Αν το ίδιο ρήμα έκανε «ό,τι ταιριάζει στην κατάσταση», μια απόφαση του διαχειριστή ανάμεσα στο κλικ και
 * στο αίτημα θα μετέτρεπε την απόσυρση σε αποδέσμευση. Εδώ: **μόνο** `pending-review`, αλλιώς `409`.
 *
 * 🔒 Μόνο η εκκρεμής αίτηση **του καλούντος**: ξένη ⇒ «καμία», όχι «υπάρχει». Σώμα: κανένα.
 * ⚠️ `withSensitiveRateLimit` (ίδια βαθμίδα με τα αδέλφια) · `withPersonalOrOrgAuth` = σύνορο ταυτότητας **και**
 * ιδεμποτίας (`Idempotency-Key`, CHECK 3.92).
 */

import { NextResponse } from 'next/server';

import { withPersonalOrOrgAuth } from '@/lib/auth/personal-scope-middleware';
import { nowISO } from '@/lib/date-local';
import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { withSensitiveRateLimit } from '@/lib/middleware/with-rate-limit';
import { withdrawOwnershipVerification } from '@/services/ownership/ownership-verification-revoke.service';
import { readPendingVerification } from '@/services/ownership/verified-ownership.reader';
import {
  forOwnerProperty,
  latestResponse,
  unavailable,
  type RouteContext,
  type ViewBody,
} from '../_ownership-verification-route';

const postHandler = forOwnerProperty<ViewBody>(async (_request, actor, ownerPropertyId) => {
  try {
    const db = getAdminFirestore();
    const pending = await readPendingVerification(db, ownerPropertyId, actor.ctx.uid);
    if (pending === null) return NextResponse.json({ error: 'not-withdrawable' }, { status: 409 });
    const outcome = await withdrawOwnershipVerification(db, { verificationId: pending.id, uid: actor.ctx.uid, nowIso: nowISO() });
    if (outcome.kind === 'refused') return NextResponse.json({ error: outcome.reason }, { status: 409 });
    return await latestResponse(ownerPropertyId, actor.ctx.uid);
  } catch (error) {
    return unavailable('Η απόσυρση της αίτησης επαλήθευσης δεν ολοκληρώθηκε', ownerPropertyId, error);
  }
});

export const POST = withSensitiveRateLimit(withPersonalOrOrgAuth<ViewBody, RouteContext>(postHandler));
