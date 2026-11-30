/**
 * @fileoverview Τα κοινά της **επαλήθευσης κατοχής** στο σύρμα (ADR-900 §3.8 · §3.8.2) — ό,τι μοιράζονται το
 * `route.ts` (κατάσταση · υποβολή · αποδέσμευση) και το `withdraw/route.ts` (απόσυρση): το id από τη διαδρομή, το
 * σώμα σφάλματος, η απάντηση «η τελευταία προσπάθεια» και η βλάβη.
 *
 * ⚠️ **Όχι route**: κανένα εξαγόμενο `GET/POST/…` εδώ (CHECK 3.92 — handler σε κοινό αρχείο θα κάλυπτε ψευδώς τα
 * routes που το καλούν). Το σύνορο (`withPersonalOrOrgAuth`) το δηλώνει **κάθε** route.
 */

import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';

import type { ApiActor } from '@/lib/auth/personal-scope-middleware';
import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { createModuleLogger } from '@/lib/telemetry';
import type { SubmitOutcome } from '@/services/ownership/ownership-verification.service';
import { readVerificationView } from '@/services/ownership/ownership-verification-record';
import type { RevokeOutcome, WithdrawOutcome } from '@/services/ownership/ownership-verification-revoke.service';
import { readLatestVerification } from '@/services/ownership/verified-ownership.reader';
import type { OwnershipEligibility, OwnershipVerificationView } from '@/types/ownership-verification';

const logger = createModuleLogger('api/ownership-verification');

export type RouteContext = { params: Promise<{ ownerPropertyId: string }> };

export type ErrorBody = {
  readonly error:
    | 'MISSING_ID'
    | 'MALFORMED'
    | 'UNAVAILABLE'
    | Extract<SubmitOutcome, { kind: 'refused' }>['reason']
    | Extract<RevokeOutcome, { kind: 'refused' }>['reason']
    | Extract<WithdrawOutcome, { kind: 'refused' }>['reason'];
};

export const NO_STORE = { 'Cache-Control': 'no-store' } as const;

/** `eligibility` μόνο στο `GET` (§3.8.3): η υποβολή/απόσυρση/αποδέσμευση δεν αλλάζουν την ταυτότητα του λογαριασμού. */
export type ViewBody =
  | { readonly verification: OwnershipVerificationView | null; readonly eligibility?: OwnershipEligibility }
  | ErrorBody;

type OwnerPropertyHandler<B> = (request: NextRequest, actor: ApiActor, ownerPropertyId: string) => Promise<NextResponse<B>>;

/** Το id της αγγελίας από τη διαδρομή — κενό ⇒ 400 πριν από κάθε ανάγνωση (ένα σημείο για κάθε μέθοδο). */
export function forOwnerProperty<B>(handler: OwnerPropertyHandler<B | ErrorBody>) {
  return async (request: NextRequest, actor: ApiActor, routeContext?: RouteContext): Promise<NextResponse<B | ErrorBody>> => {
    const ownerPropertyId = (await routeContext?.params)?.ownerPropertyId?.trim() ?? '';
    if (ownerPropertyId === '') return NextResponse.json({ error: 'MISSING_ID' }, { status: 400 });
    return handler(request, actor, ownerPropertyId);
  };
}

/**
 * Η **τελευταία** προσπάθεια του καλούντος, ως προβολή (με το όνομα του ΠΚΑ, §3.8.2). 🔒 Το ερώτημα φέρει ΠΑΝΤΑ τον
 * `uid` του καλούντος: ξένη αγγελία ⇒ `null`, όχι «υπάρχει».
 */
export async function latestResponse(
  ownerPropertyId: string,
  uid: string,
  eligibility?: OwnershipEligibility,
): Promise<NextResponse<ViewBody>> {
  const db = getAdminFirestore();
  const latest = await readLatestVerification(db, ownerPropertyId, uid);
  const verification = latest === null ? null : await readVerificationView(db, latest);
  return NextResponse.json(eligibility === undefined ? { verification } : { verification, eligibility }, { headers: NO_STORE });
}

export function unavailable(message: string, ownerPropertyId: string, error: unknown): NextResponse<ErrorBody> {
  logger.error(message, { data: { ownerPropertyId }, error: error instanceof Error ? error.message : String(error) });
  return NextResponse.json({ error: 'UNAVAILABLE' }, { status: 503 });
}
