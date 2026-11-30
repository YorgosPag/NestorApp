/**
 * @fileoverview **ΕΠΑΛΗΘΕΥΣΗ ΚΑΤΟΧΗΣ ΜΕ ΠΚΑ** — η κατάσταση (`GET`), η υποβολή (`POST`) και η αποδέσμευση
 * (`DELETE`, ADR-900 §8 #2 Β3). Η **απόσυρση** εκκρεμούς αίτησης ζει χωριστά (`withdraw/route.ts`, §3.8.2): ρητή
 * πράξη, όχι υπερφόρτωση του `DELETE` («ήθελα απόσυρση, έγινε αποδέσμευση»).
 * @related ADR-900 §3.8 · services/ownership/ownership-verification.service.ts · CHECK 3.78 · CHECK 3.92
 *
 * 🔑 **Το σώμα κουβαλά ΜΟΝΟ το `fileId`** του ΠΚΑ στον φάκελο της αγγελίας. Όνομα και ΑΦΜ **δεν** έρχονται
 * από τη φόρμα: είναι η ταυτότητα του λογαριασμού (`users/{uid}`), με τον **έναν** γραφέα ΑΦΜ (mod-11).
 *
 * ⚠️ **`withSensitiveRateLimit`**: κάθε υποβολή κατεβάζει αρχείο, ελέγχει κρυπτογραφικά σφραγίδα και
 * αναλύει PDF — βαρύ έργο ανά αίτημα, και η επανάληψη είναι μαντεψιά πάνω σε ξένους ΚΑΕΚ/ΑΦΜ.
 * ⚠️ **`withPersonalOrOrgAuth`**: ο ιδιοκτήτης είναι ιδιώτης· την κατοχή την κρίνει η υπηρεσία
 * (`mayAdminister`, μόνο ιδιωτική θεματοφυλακή). Η ιδεμποτία (`Idempotency-Key`) είναι του συνόρου.
 */

import { NextResponse } from 'next/server';

import { withPersonalOrOrgAuth } from '@/lib/auth/personal-scope-middleware';
import { nowISO } from '@/lib/date-local';
import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { withSensitiveRateLimit } from '@/lib/middleware/with-rate-limit';
import { verifyPdfSeal } from '@/server/pdf-seal/verify-pdf-seal';
import { extractPdfText } from '@/services/pdf/pdf-rasterize.service';
import { isSha256Hex } from '@/lib/hash/sha256';
import {
  readOwnershipEligibility,
  submitOwnershipVerification,
  type SubmitOutcome,
} from '@/services/ownership/ownership-verification.service';
import { revokeOwnershipVerification } from '@/services/ownership/ownership-verification-revoke.service';
import { readActiveVerification } from '@/services/ownership/verified-ownership.reader';
import type { OwnershipVerificationView } from '@/types/ownership-verification';
import {
  forOwnerProperty,
  latestResponse,
  NO_STORE,
  unavailable,
  type ErrorBody,
  type RouteContext,
  type ViewBody,
} from './_ownership-verification-route';

/**
 * Η κατάσταση **και** η επιλεξιμότητα (§3.8.3): η οθόνη ξέρει **πριν** ζητήσει αρχείο αν το ΠΚΑ θα απορριπτόταν.
 * Αδύνατη ανάγνωση ταυτότητας ⇒ «επιτρέπεται» (δεν κρύβουμε τον επιλογέα για βλάβη· κρίνει ξανά το `POST`).
 */
const getHandler = forOwnerProperty<ViewBody>(async (_request, actor, ownerPropertyId) => {
  try {
    const eligibility = await readOwnershipEligibility(getAdminFirestore(), actor.ctx.uid);
    return await latestResponse(ownerPropertyId, actor.ctx.uid, eligibility === 'unavailable' ? { identity: 'complete' } : eligibility);
  } catch (error) {
    return unavailable('Η κατάσταση επαλήθευσης δεν διαβάστηκε', ownerPropertyId, error);
  }
});

/** Άρνηση → HTTP: ξένη αγγελία 404 · εκκρεμής αίτηση 409 (σύγκρουση με την τρέχουσα κατάσταση) · αλλιώς 422. */
function refusalStatusOf(reason: Extract<SubmitOutcome, { kind: 'refused' }>['reason']): number {
  // `evidence-mismatch` ⇒ 422 μαζί με τις άλλες αρνήσεις περιεχομένου (το αίτημα είναι καλοσχηματισμένο, το έγγραφο όχι αυτό).
  if (reason === 'not-your-property') return 404;
  return reason === 'request-pending' ? 409 : 422;
}

/** Αποτέλεσμα → HTTP. Η άρνηση είναι 4xx με όνομα· η βλάβη 503 («ξαναδοκίμασε, μην αλλάξεις τίποτα»). */
function responseOf(outcome: SubmitOutcome): NextResponse<{ readonly verification: OwnershipVerificationView } | ErrorBody> {
  switch (outcome.kind) {
    case 'judged':
      return NextResponse.json({ verification: outcome.view }, { headers: NO_STORE });
    case 'unavailable':
      return NextResponse.json({ error: 'UNAVAILABLE' }, { status: 503 });
    case 'refused':
      return NextResponse.json({ error: outcome.reason }, { status: refusalStatusOf(outcome.reason) });
  }
}

const postHandler = forOwnerProperty<{ readonly verification: OwnershipVerificationView }>(
  async (request, actor, ownerPropertyId) => {
    const body: unknown = await request.json().catch(() => null);
    const fields = typeof body === 'object' && body !== null ? (body as { fileId?: unknown; sha256?: unknown }) : {};
    const { fileId, sha256 } = fields;
    if (typeof fileId !== 'string' || fileId.trim() === '') return NextResponse.json({ error: 'MALFORMED' }, { status: 400 });
    // §3.8.3 — το αποτύπωμα είναι προαιρετικό (παλιός πελάτης), αλλά αν σταλεί πρέπει να είναι SHA-256 hex.
    const claimed = isSha256Hex(sha256) ? sha256 : null;
    if (sha256 !== undefined && claimed === null) return NextResponse.json({ error: 'MALFORMED' }, { status: 400 });

    const outcome = await submitOwnershipVerification(
      getAdminFirestore(),
      { uid: actor.ctx.uid, ownerPropertyId, fileId: fileId.trim(), sha256: claimed },
      { verifySeal: verifyPdfSeal, readPdfText: extractPdfText, nowIso: nowISO() },
    );
    return responseOf(outcome);
  },
);

/**
 * **Αποδέσμευση** (σχήμα Zillow «unclaim», ADR-900 §8 #2 Β3): ο κάτοχος ανακαλεί τη **δική** του ενεργή απόδειξη.
 * Λόγος πάντα `owner-request` ⇒ η δημόσια μονάδα **μένει** (το σπίτι υπάρχει). Ίδιος γραφέας με την ουρά.
 */
const deleteHandler = forOwnerProperty<ViewBody>(async (_request, actor, ownerPropertyId) => {
  try {
    // 🔒 Μόνο η ενεργή απόδειξη **του καλούντος**: ξένη ⇒ «καμία ενεργή», όχι «υπάρχει».
    const active = await readActiveVerification(getAdminFirestore(), ownerPropertyId, actor.ctx.uid);
    if (active === null) return NextResponse.json({ error: 'not-revocable' }, { status: 409 });
    const outcome = await revokeOwnershipVerification(getAdminFirestore(), {
      verificationId: active.id,
      actor: { kind: 'owner', uid: actor.ctx.uid },
      reason: 'owner-request',
      note: null,
      nowIso: nowISO(),
    });
    if (outcome.kind === 'refused') return NextResponse.json({ error: outcome.reason }, { status: 409 });
    return await latestResponse(ownerPropertyId, actor.ctx.uid);
  } catch (error) {
    return unavailable('Η αποδέσμευση κατοχής δεν ολοκληρώθηκε', ownerPropertyId, error);
  }
});

export const GET = withSensitiveRateLimit(withPersonalOrOrgAuth<ViewBody, RouteContext>(getHandler));

export const POST = withSensitiveRateLimit(
  withPersonalOrOrgAuth<{ readonly verification: OwnershipVerificationView } | ErrorBody, RouteContext>(postHandler),
);

export const DELETE = withSensitiveRateLimit(withPersonalOrOrgAuth<ViewBody, RouteContext>(deleteHandler));
